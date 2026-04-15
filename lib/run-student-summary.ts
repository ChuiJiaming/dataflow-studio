import { LlmUsageCallType, LlmUsageTriggerSource, Prisma, TxnStatus } from "@prisma/client";

import { resolveLlmConnection } from "@/lib/llm-config-store";
import { generateWithOpenAICompatibleGateway } from "@/lib/llm-generate";
import { sha256Hex } from "@/lib/llm";
import { prisma } from "@/lib/prisma";
import { endOfShanghaiDay, shanghaiDayKey, startOfShanghaiDay } from "@/lib/stat/date";
import { VALID_TXN_TYPES } from "@/lib/stat/constants";

const metricLabelMap: Record<string, string> = {
  avg_monthly_txn_count: "月均消费笔数",
  avg_daily_amount: "日均消费金额",
  total_txn_count: "总消费笔数",
  total_amount: "总消费金额",
  consume_days: "消费天数",
};

type DailyRow = {
  date: string;
  txnCount: number;
  totalAmount: number;
};

export type RunStudentSummaryCache = {
  summary: string | null;
  generatedAt: Date | null;
  modelId: string | null;
  updatedAt: Date | null;
};

export type GenerateRunStudentSummaryInput = {
  runId: bigint;
  studentNo: string;
  force?: boolean;
  triggerSource?: LlmUsageTriggerSource;
};

export type GenerateRunStudentSummaryResult = {
  summary: string;
  generatedAt: Date;
  modelId: string;
  source: "cache" | "generated";
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    usageAvailable: boolean;
  } | null;
};

function toDecimalNumber(value: Prisma.Decimal | number | string) {
  if (value instanceof Prisma.Decimal) {
    return Number(value.toString());
  }
  return Number(value);
}

function toDateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

function listDateKeys(startDate: string, endDate: string) {
  const result: string[] = [];
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) {
    return result;
  }

  const cursor = new Date(start);
  while (cursor <= end) {
    result.push(toDateOnly(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

function buildPrompt(template: string, contextJson: string) {
  if (template.includes("{{context_json}}")) {
    return template.replace(/\{\{\s*context_json\s*\}\}/g, contextJson);
  }

  return `${template}\n\n【结构化数据（JSON）】\n${contextJson}`;
}

function buildTrendSummary(
  startDate: string,
  endDate: string,
  transactions: Array<{ txnTime: Date; amount: Prisma.Decimal }>
) {
  const dateKeys = listDateKeys(startDate, endDate);
  const bucket = new Map<string, { txnCount: number; totalAmountCents: number }>();
  let totalTxnCount = 0;
  let totalAmountCents = 0;

  for (const transaction of transactions) {
    const dateKey = shanghaiDayKey(transaction.txnTime);
    const amount = toDecimalNumber(transaction.amount);
    const amountCents = Math.round(amount * 100);

    totalTxnCount += 1;
    totalAmountCents += amountCents;

    const current = bucket.get(dateKey) ?? {
      txnCount: 0,
      totalAmountCents: 0,
    };
    current.txnCount += 1;
    current.totalAmountCents += amountCents;
    bucket.set(dateKey, current);
  }

  const daily: DailyRow[] = dateKeys.map((date) => {
    const current = bucket.get(date);
    return {
      date,
      txnCount: current?.txnCount ?? 0,
      totalAmount: Number((((current?.totalAmountCents ?? 0) as number) / 100).toFixed(2)),
    };
  });

  const noConsumptionDays = daily.filter((row) => row.totalAmount <= 0).length;
  const peakDay = daily.reduce<DailyRow | null>((currentPeak, row) => {
    if (!currentPeak || row.totalAmount > currentPeak.totalAmount) {
      return row;
    }
    return currentPeak;
  }, null);

  return {
    daily,
    totalTxnCount,
    totalAmount: Number((totalAmountCents / 100).toFixed(2)),
    totalDays: daily.length,
    noConsumptionDays,
    peakDay,
  };
}

export async function readRunStudentSummaryCache(input: {
  runId: bigint;
  studentNo: string;
}) {
  const normalizedStudentNo = input.studentNo.trim();
  if (!normalizedStudentNo) {
    return null;
  }

  const [resultExists, cached] = await prisma.$transaction([
    prisma.statTaskResult.findUnique({
      where: {
        runId_studentNo: {
          runId: input.runId,
          studentNo: normalizedStudentNo,
        },
      },
      select: {
        id: true,
      },
    }),
    prisma.statRunStudentSummary.findUnique({
      where: {
        runId_studentNo: {
          runId: input.runId,
          studentNo: normalizedStudentNo,
        },
      },
      select: {
        summaryText: true,
        generatedAt: true,
        modelId: true,
        updatedAt: true,
      },
    }),
  ]);

  if (!resultExists) {
    return null;
  }

  return {
    summary: cached?.summaryText ?? null,
    generatedAt: cached?.generatedAt ?? null,
    modelId: cached?.modelId ?? null,
    updatedAt: cached?.updatedAt ?? null,
  } satisfies RunStudentSummaryCache;
}

export async function generateRunStudentSummary(
  input: GenerateRunStudentSummaryInput
): Promise<GenerateRunStudentSummaryResult> {
  const normalizedStudentNo = input.studentNo.trim();
  if (!normalizedStudentNo) {
    throw new Error("studentNo is required.");
  }

  const [runResult, existingSummary] = await prisma.$transaction([
    prisma.statTaskResult.findUnique({
      where: {
        runId_studentNo: {
          runId: input.runId,
          studentNo: normalizedStudentNo,
        },
      },
      include: {
        student: {
          select: {
            studentNo: true,
            name: true,
            collegeName: true,
            majorName: true,
            grade: true,
            className: true,
          },
        },
        run: {
          select: {
            id: true,
            runNo: true,
            task: {
              select: {
                taskName: true,
                startDate: true,
                endDate: true,
                rule: {
                  select: {
                    name: true,
                    conditions: {
                      select: {
                        metricKey: true,
                        operator: true,
                        thresholdValue: true,
                        logicGroup: true,
                      },
                      orderBy: {
                        id: "asc",
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.statRunStudentSummary.findUnique({
      where: {
        runId_studentNo: {
          runId: input.runId,
          studentNo: normalizedStudentNo,
        },
      },
    }),
  ]);

  if (!runResult) {
    throw new Error("Student result not found in this run.");
  }

  const connection = await resolveLlmConnection({});
  const modelId = connection.selectedModelId?.trim();
  if (!modelId) {
    throw new Error("请先在模型配置中选择模型。");
  }
  const studentSummaryPrompt = connection.studentSummaryPrompt.trim();
  if (!studentSummaryPrompt) {
    throw new Error("请先在模型配置中填写单个评估总结 Prompt。");
  }

  const taskStartDate = toDateOnly(runResult.run.task.startDate);
  const taskEndDate = toDateOnly(runResult.run.task.endDate);
  const periodStart = startOfShanghaiDay(runResult.run.task.startDate);
  const periodEnd = endOfShanghaiDay(runResult.run.task.endDate);

  const transactions = await prisma.cardTransaction.findMany({
    where: {
      studentNo: normalizedStudentNo,
      txnTime: {
        gte: periodStart,
        lte: periodEnd,
      },
      txnStatus: TxnStatus.SUCCESS,
      amount: {
        gt: new Prisma.Decimal(0),
      },
      txnType: {
        in: [...VALID_TXN_TYPES],
      },
    },
    select: {
      txnTime: true,
      amount: true,
    },
    orderBy: [{ txnTime: "asc" }],
  });

  const trendSummary = buildTrendSummary(taskStartDate, taskEndDate, transactions);
  const amountThreshold =
    runResult.run.task.rule.conditions.find(
      (condition) =>
        condition.metricKey === "avg_daily_amount" || condition.metricKey === "total_amount"
    ) ?? null;
  const amountThresholdValue = amountThreshold ? toDecimalNumber(amountThreshold.thresholdValue) : null;
  const overThresholdDays =
    amountThresholdValue === null
      ? null
      : trendSummary.daily.filter((row) => row.totalAmount >= amountThresholdValue).length;

  const contextPayload = {
    student: {
      studentNo: runResult.student.studentNo,
      name: runResult.student.name,
      collegeName: runResult.student.collegeName,
      majorName: runResult.student.majorName,
      grade: runResult.student.grade,
      className: runResult.student.className,
    },
    run: {
      runId: runResult.run.id.toString(),
      runNo: runResult.run.runNo,
    },
    task: {
      taskName: runResult.run.task.taskName,
      startDate: taskStartDate,
      endDate: taskEndDate,
      dayCount: trendSummary.totalDays,
    },
    rule: {
      name: runResult.run.task.rule.name,
      conditions: runResult.run.task.rule.conditions.map((condition) => ({
        metricKey: condition.metricKey,
        metricLabel: metricLabelMap[condition.metricKey] ?? condition.metricKey,
        operator: condition.operator,
        thresholdValue: toDecimalNumber(condition.thresholdValue),
        logicGroup: condition.logicGroup,
      })),
    },
    resultSnapshot: {
      totalTxnCount: runResult.totalTxnCount,
      totalAmount: toDecimalNumber(runResult.totalAmount),
      consumeDays: runResult.consumeDays,
      avgMonthlyTxnCount: toDecimalNumber(runResult.avgMonthlyTxnCount),
      avgDailyAmount: toDecimalNumber(runResult.avgDailyAmount),
      isCandidate: runResult.isCandidate,
    },
    periodStats: {
      totalTxnCount: trendSummary.totalTxnCount,
      totalAmount: trendSummary.totalAmount,
      noConsumptionDays: trendSummary.noConsumptionDays,
      overThresholdDays,
      amountThreshold: amountThresholdValue,
      peakDay: trendSummary.peakDay,
    },
    dailySeries: trendSummary.daily,
  };

  const contextJson = JSON.stringify(contextPayload, null, 2);
  const promptText = buildPrompt(studentSummaryPrompt, contextJson);
  const promptHash = sha256Hex(
    JSON.stringify({
      modelId,
      studentSummaryPrompt,
    })
  );
  const contextHash = sha256Hex(contextJson);

  if (
    !input.force &&
    existingSummary &&
    existingSummary.modelId === modelId &&
    existingSummary.promptHash === promptHash &&
    existingSummary.contextHash === contextHash &&
    existingSummary.summaryText.trim()
  ) {
    return {
      summary: existingSummary.summaryText,
      generatedAt: existingSummary.generatedAt,
      modelId,
      source: "cache",
      usage: null,
    };
  }

  const generation = await generateWithOpenAICompatibleGateway({
    apiBaseUrl: connection.apiBaseUrl,
    apiKey: connection.apiKey,
    modelId,
    prompt: promptText,
    temperature: 0.3,
    maxOutputTokens: 900,
  });

  const summaryText = generation.text.trim();
  if (!summaryText) {
    throw new Error("模型返回为空，请稍后重试。");
  }

  const saved = await prisma.$transaction(async (tx) => {
    const summary = await tx.statRunStudentSummary.upsert({
      where: {
        runId_studentNo: {
          runId: input.runId,
          studentNo: normalizedStudentNo,
        },
      },
      create: {
        runId: input.runId,
        studentNo: normalizedStudentNo,
        modelId,
        promptHash,
        contextHash,
        summaryText,
        contextPayload,
      },
      update: {
        modelId,
        promptHash,
        contextHash,
        summaryText,
        contextPayload,
        generatedAt: new Date(),
      },
      select: {
        summaryText: true,
        generatedAt: true,
        modelId: true,
      },
    });

    await tx.llmUsageLog.create({
      data: {
        runId: input.runId,
        studentNo: normalizedStudentNo,
        callType: LlmUsageCallType.STUDENT_SUMMARY,
        triggerSource: input.triggerSource ?? LlmUsageTriggerSource.MANUAL,
        modelId,
        inputTokens: generation.usage.inputTokens,
        outputTokens: generation.usage.outputTokens,
        totalTokens: generation.usage.totalTokens,
        usageAvailable: generation.usage.usageAvailable,
      },
    });

    return summary;
  });

  return {
    summary: saved.summaryText,
    generatedAt: saved.generatedAt,
    modelId: saved.modelId,
    source: "generated",
    usage: generation.usage,
  };
}
