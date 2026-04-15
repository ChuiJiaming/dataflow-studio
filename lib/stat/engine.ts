import {
  Prisma,
  SummaryDimensionType,
  StudentScopeType,
  TaskRunStatus,
  TxnStatus,
} from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { VALID_TXN_TYPES } from "@/lib/stat/constants";
import {
  asUtcDate,
  endOfShanghaiDay,
  monthCountInclusive,
  shanghaiDayKey,
  startOfShanghaiDay,
  toShanghaiRunNo,
} from "@/lib/stat/date";
import {
  assertWindowLongerThan30Days,
  convertMonthlyThresholdByWindow,
  round2,
  shouldConvertMetricThreshold,
  windowDaysInclusive,
} from "@/lib/stat/window";

const METRIC_LABELS: Record<string, string> = {
  total_txn_count: "总消费笔数",
  total_amount: "总消费金额",
  consume_days: "消费天数",
  avg_monthly_txn_count: "月均消费笔数",
  avg_daily_amount: "日均消费金额",
};

type MetricSnapshot = {
  total_txn_count: number;
  total_amount: number;
  consume_days: number;
  avg_monthly_txn_count: number;
  avg_daily_amount: number;
};

type StudentAggregate = {
  studentNo: string;
  collegeName: string;
  majorName: string;
  grade: string;
  totalTxnCount: number;
  totalAmountCents: number;
  consumeDaysSet: Set<string>;
  dailyTxnCounts: Map<string, number>;
};

type ConditionInput = {
  metricKey: string;
  operator: string;
  thresholdValue: Prisma.Decimal;
  logicGroup: string;
};

type ConditionCheck = {
  metricKey: string;
  metricLabel: string;
  operator: string;
  logicGroup: string;
  thresholdValueOriginal: number;
  thresholdValueConverted: number;
  actualValue: number;
  actualMonthlyValue: number | null;
  conversionApplied: boolean;
  windowDays: number;
  passed: boolean;
  summary: string;
};

type SelectionReason = {
  summary: string;
  matchedConditions: number;
  totalConditions: number;
  logicGroup: string;
  highlights: string[];
};

function toDecimalString(value: number) {
  return round2(value).toFixed(2);
}

function parseThreshold(value: Prisma.Decimal) {
  return Number(value.toString());
}

function evaluateCondition(metricValue: number, operator: string, threshold: number) {
  switch (operator) {
    case ">=":
      return metricValue >= threshold;
    case "<=":
      return metricValue <= threshold;
    case ">":
      return metricValue > threshold;
    case "<":
      return metricValue < threshold;
    case "=":
      return Math.abs(metricValue - threshold) < 1e-6;
    default:
      return false;
  }
}

function buildSelectionReason(
  isCandidate: boolean,
  logicGroup: string,
  checks: ConditionCheck[]
): SelectionReason {
  if (checks.length === 0) {
    return {
      summary: "规则未配置条件，当前批次不会命中任何学生。",
      matchedConditions: 0,
      totalConditions: 0,
      logicGroup: "AND",
      highlights: [],
    };
  }

  const matchedConditions = checks.filter((check) => check.passed).length;
  const nonMatchedConditions = checks.length - matchedConditions;
  const focus = isCandidate
    ? checks.filter((check) => check.passed)
    : checks.filter((check) => !check.passed);
  const highlights = (focus.length > 0 ? focus : checks)
    .slice(0, 3)
    .map((check) => check.summary);

  return {
    summary: isCandidate
      ? `命中规则：满足 ${matchedConditions}/${checks.length} 条条件（${logicGroup}）`
      : `未命中规则：未满足 ${nonMatchedConditions}/${checks.length} 条条件（${logicGroup}）`,
    matchedConditions,
    totalConditions: checks.length,
    logicGroup,
    highlights,
  };
}

function evaluateCandidate(
  snapshot: MetricSnapshot,
  conditions: ConditionInput[],
  windowDays: number
) {
  if (conditions.length === 0) {
    return {
      isCandidate: false,
      conditionChecks: [] as ConditionCheck[],
      selectionReason: buildSelectionReason(false, "AND", []),
    };
  }

  const logicGroup = conditions[0]?.logicGroup?.toUpperCase() === "OR" ? "OR" : "AND";

  const conditionChecks = conditions.map((condition): ConditionCheck => {
    const metricLabel = METRIC_LABELS[condition.metricKey] ?? condition.metricKey;
    const thresholdValueOriginal = round2(parseThreshold(condition.thresholdValue));
    const conversionApplied = shouldConvertMetricThreshold(condition.metricKey);
    const thresholdValueConverted = conversionApplied
      ? convertMonthlyThresholdByWindow(thresholdValueOriginal, windowDays)
      : thresholdValueOriginal;

    const metricValueFromSnapshot =
      snapshot[condition.metricKey as keyof MetricSnapshot] ?? Number.NaN;
    const actualValue = conversionApplied
      ? round2(snapshot.total_txn_count)
      : round2(metricValueFromSnapshot);
    const actualMonthlyValue = conversionApplied
      ? round2(snapshot.avg_monthly_txn_count)
      : null;

    const passed =
      !Number.isNaN(actualValue) &&
      evaluateCondition(actualValue, condition.operator, thresholdValueConverted);

    const summary = conversionApplied
      ? `${metricLabel}（区间总笔数）${actualValue} ${condition.operator} ${thresholdValueConverted}（原月均阈值 ${thresholdValueOriginal}）`
      : `${metricLabel}${actualValue} ${condition.operator} ${thresholdValueConverted}`;

    return {
      metricKey: condition.metricKey,
      metricLabel,
      operator: condition.operator,
      logicGroup: condition.logicGroup,
      thresholdValueOriginal,
      thresholdValueConverted,
      actualValue,
      actualMonthlyValue,
      conversionApplied,
      windowDays,
      passed,
      summary,
    };
  });

  const evaluations = conditionChecks.map((check) => check.passed);
  const isCandidate = logicGroup === "OR" ? evaluations.some(Boolean) : evaluations.every(Boolean);

  return {
    isCandidate,
    conditionChecks,
    selectionReason: buildSelectionReason(isCandidate, logicGroup, conditionChecks),
  };
}

async function createRunningRun(taskId: bigint, triggeredBy?: string | undefined) {
  const now = new Date();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const suffix = attempt === 0 ? "" : String(attempt);
    const runNo = `${toShanghaiRunNo(now)}${suffix}`;

    try {
      return await prisma.statTaskRun.create({
        data: {
          taskId,
          runNo,
          dataWatermark: now,
          startedAt: now,
          status: TaskRunStatus.RUNNING,
          triggeredBy,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        continue;
      }

      throw error;
    }
  }

  throw new Error("Failed to generate unique run_no for task run.");
}

function buildStudentAggregateMap(
  students: Array<{
    studentNo: string;
    collegeName: string;
    majorName: string;
    grade: string;
  }>
) {
  const studentMap = new Map<string, StudentAggregate>();

  for (const student of students) {
    studentMap.set(student.studentNo, {
      studentNo: student.studentNo,
      collegeName: student.collegeName,
      majorName: student.majorName,
      grade: student.grade,
      totalTxnCount: 0,
      totalAmountCents: 0,
      consumeDaysSet: new Set<string>(),
      dailyTxnCounts: new Map<string, number>(),
    });
  }

  return studentMap;
}

function applyTransactionsToStudentAggregate(
  studentMap: Map<string, StudentAggregate>,
  transactions: Array<{
    studentNo: string;
    txnTime: Date;
    amount: Prisma.Decimal;
  }>
) {
  for (const txn of transactions) {
    const aggregate = studentMap.get(txn.studentNo);
    if (!aggregate) {
      continue;
    }

    const amountCents = Math.round(Number(txn.amount.toString()) * 100);
    const dayKey = shanghaiDayKey(txn.txnTime);

    aggregate.totalTxnCount += 1;
    aggregate.totalAmountCents += amountCents;
    aggregate.consumeDaysSet.add(dayKey);
    aggregate.dailyTxnCounts.set(dayKey, (aggregate.dailyTxnCounts.get(dayKey) ?? 0) + 1);
  }
}

function buildAnalysisSignals(row: StudentAggregate, windowDays: number) {
  const sortedDailyTxnCounts = [...row.dailyTxnCounts.entries()]
    .map(([date, txnCount]) => ({ date, txnCount }))
    .sort((left, right) => {
      if (right.txnCount !== left.txnCount) {
        return right.txnCount - left.txnCount;
      }
      return left.date.localeCompare(right.date);
    });

  return {
    windowDays,
    totalTxnCount: row.totalTxnCount,
    consumeDays: row.consumeDaysSet.size,
    maxDailyTxnCount: sortedDailyTxnCounts[0]?.txnCount ?? 0,
    topDailyTxnCounts: sortedDailyTxnCounts.slice(0, 3),
  };
}

function chunkArray<T>(items: T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

export async function executeTaskRun(taskId: bigint, triggeredBy?: string) {
  const task = await prisma.statTask.findUnique({
    where: { id: taskId },
    include: {
      rule: {
        include: {
          conditions: true,
        },
      },
    },
  });

  if (!task) {
    throw new Error("Task not found.");
  }

  if (!task.rule) {
    throw new Error("Task has no bound rule.");
  }

  if (
    task.studentScopeType === StudentScopeType.GRADE &&
    !task.studentScopeGrade?.trim()
  ) {
    throw new Error("任务的学生范围缺少年级，无法执行。");
  }

  assertWindowLongerThan30Days(task.startDate, task.endDate);

  const run = await createRunningRun(taskId, triggeredBy);
  const runId = run.id;

  try {
    const periodStart = startOfShanghaiDay(task.startDate);
    const periodEnd = endOfShanghaiDay(task.endDate);
    const windowDays = windowDaysInclusive(task.startDate, task.endDate);
    const monthCount = monthCountInclusive(task.startDate, task.endDate);

    const studentWhere =
      task.studentScopeType === StudentScopeType.GRADE
        ? { grade: task.studentScopeGrade ?? "" }
        : undefined;

    const scopedStudents = await prisma.student.findMany({
      where: studentWhere,
      select: {
        studentNo: true,
        collegeName: true,
        majorName: true,
        grade: true,
      },
      orderBy: {
        studentNo: "asc",
      },
    });

    const studentAggregateMap = buildStudentAggregateMap(scopedStudents);

    if (scopedStudents.length > 0) {
      const transactions = await prisma.cardTransaction.findMany({
        where: {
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
          ...(studentWhere ? { student: studentWhere } : {}),
        },
        select: {
          studentNo: true,
          txnTime: true,
          amount: true,
        },
      });

      applyTransactionsToStudentAggregate(studentAggregateMap, transactions);
    }

    const aggregateRows = [...studentAggregateMap.values()];

    const resultRows = aggregateRows.map((row) => {
      const totalAmount = row.totalAmountCents / 100;
      const consumeDays = row.consumeDaysSet.size;
      const avgMonthlyTxnCount = windowDays === 0 ? 0 : (row.totalTxnCount * 30) / windowDays;
      const avgDailyAmount = consumeDays === 0 ? 0 : totalAmount / consumeDays;

      const snapshot: MetricSnapshot = {
        total_txn_count: row.totalTxnCount,
        total_amount: round2(totalAmount),
        consume_days: consumeDays,
        avg_monthly_txn_count: round2(avgMonthlyTxnCount),
        avg_daily_amount: round2(avgDailyAmount),
      };

      const { isCandidate, conditionChecks, selectionReason } = evaluateCandidate(
        snapshot,
        task.rule.conditions,
        windowDays
      );

      return {
        runId,
        studentNo: row.studentNo,
        totalTxnCount: snapshot.total_txn_count,
        totalAmount: toDecimalString(snapshot.total_amount),
        consumeDays: snapshot.consume_days,
        avgMonthlyTxnCount: toDecimalString(snapshot.avg_monthly_txn_count),
        avgDailyAmount: toDecimalString(snapshot.avg_daily_amount),
        isCandidate,
        conditionChecks,
        selectionReason,
        analysisSignals: buildAnalysisSignals(row, windowDays),
        collegeName: row.collegeName,
        majorName: row.majorName,
        grade: row.grade,
      };
    });

    if (resultRows.length > 0) {
      const payloads = resultRows.map((row) => ({
        runId: row.runId,
        studentNo: row.studentNo,
        totalTxnCount: row.totalTxnCount,
        totalAmount: row.totalAmount,
        consumeDays: row.consumeDays,
        avgMonthlyTxnCount: row.avgMonthlyTxnCount,
        avgDailyAmount: row.avgDailyAmount,
        isCandidate: row.isCandidate,
        conditionChecks: row.conditionChecks as Prisma.InputJsonValue,
        selectionReason: row.selectionReason as Prisma.InputJsonValue,
        analysisSignals: row.analysisSignals as Prisma.InputJsonValue,
      }));

      for (const chunk of chunkArray(payloads, 1000)) {
        await prisma.statTaskResult.createMany({
          data: chunk,
        });
      }
    }

    const summaryMap = new Map<
      string,
      {
        dimensionType: SummaryDimensionType;
        dimensionValue: string;
        studentCount: number;
        candidateCount: number;
      }
    >();

    const dimensionExtractors: Record<
      SummaryDimensionType,
      (row: (typeof resultRows)[number]) => string
    > = {
      [SummaryDimensionType.COLLEGE]: (row) => row.collegeName || "UNKNOWN",
      [SummaryDimensionType.MAJOR]: (row) => row.majorName || "UNKNOWN",
      [SummaryDimensionType.GRADE]: (row) => row.grade || "UNKNOWN",
    };

    for (const row of resultRows) {
      for (const dimensionType of [
        SummaryDimensionType.COLLEGE,
        SummaryDimensionType.MAJOR,
        SummaryDimensionType.GRADE,
      ]) {
        const dimensionValue = dimensionExtractors[dimensionType](row);
        const key = `${dimensionType}::${dimensionValue}`;
        const existing = summaryMap.get(key);

        if (existing) {
          existing.studentCount += 1;
          existing.candidateCount += row.isCandidate ? 1 : 0;
          continue;
        }

        summaryMap.set(key, {
          dimensionType,
          dimensionValue,
          studentCount: 1,
          candidateCount: row.isCandidate ? 1 : 0,
        });
      }
    }

    if (summaryMap.size > 0) {
      await prisma.statTaskSummary.createMany({
        data: [...summaryMap.values()].map((summary) => ({
          runId,
          dimensionType: summary.dimensionType,
          dimensionValue: summary.dimensionValue,
          studentCount: summary.studentCount,
          candidateCount: summary.candidateCount,
        })),
      });
    }

    const finishedAt = new Date();

    await prisma.statTaskRun.update({
      where: { id: runId },
      data: {
        status: TaskRunStatus.SUCCESS,
        finishedAt,
      },
    });

    return {
      runId,
      runNo: run.runNo,
      taskId,
      startedAt: run.startedAt,
      finishedAt,
      status: TaskRunStatus.SUCCESS,
      totals: {
        students: resultRows.length,
        candidates: resultRows.filter((item) => item.isCandidate).length,
        summaries: summaryMap.size,
      },
      period: {
        startDate: asUtcDate(task.startDate.toISOString().slice(0, 10)),
        endDate: asUtcDate(task.endDate.toISOString().slice(0, 10)),
        monthCount,
        windowDays,
      },
    };
  } catch (error) {
    await prisma.statTaskRun.update({
      where: { id: runId },
      data: {
        status: TaskRunStatus.FAILED,
        finishedAt: new Date(),
        errorMessage:
          error instanceof Error ? error.message.slice(0, 2000) : "Unknown error",
      },
    });

    throw error;
  }
}
