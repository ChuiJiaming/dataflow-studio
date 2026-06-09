import {
  LlmUsageCallType,
  LlmUsageTriggerSource,
  Prisma,
  RunAiReportStatus,
} from "@prisma/client";

import { resolveLlmConnection } from "@/lib/llm-config-store";
import { generateWithOpenAICompatibleGateway } from "@/lib/llm-generate";
import { sha256Hex } from "@/lib/llm";
import { prisma } from "@/lib/prisma";
import { generateRunStudentSummary } from "@/lib/run-student-summary";

type TriggerRunAiReportInput = {
  runId: bigint;
  triggerSource: LlmUsageTriggerSource;
  requestedBy?: string | null;
  force?: boolean;
  mode?: "FULL" | "REPORT_ONLY";
};

type RunAiStopScope = "FULL" | "REPORT_ONLY";

const processingRunIds = new Set<string>();
const requestedStopScopes = new Map<string, RunAiStopScope>();
const reportGenerationAbortControllers = new Map<string, AbortController>();
const MIN_REPORT_TEXT_LENGTH = 1000;
const REPORT_SUMMARY_EXCERPT_LENGTH = 120;
const REPORT_SAMPLE_SUMMARY_EXCERPT_LENGTH = 220;
const REPORT_CONTEXT_TOKEN_WARNING_THRESHOLD = 120_000;
const PHASE_TIMING_KEYS = [
  "studentPhaseStartedAt",
  "studentPhaseFinishedAt",
  "reportPhaseStartedAt",
  "reportPhaseFinishedAt",
] as const;

type PhaseTimingSnapshot = {
  studentPhaseStartedAt: Date | null;
  studentPhaseFinishedAt: Date | null;
  reportPhaseStartedAt: Date | null;
  reportPhaseFinishedAt: Date | null;
};

const EMPTY_PHASE_TIMING: PhaseTimingSnapshot = {
  studentPhaseStartedAt: null,
  studentPhaseFinishedAt: null,
  reportPhaseStartedAt: null,
  reportPhaseFinishedAt: null,
};

class RunAiReportCanceledError extends Error {
  scope: RunAiStopScope;

  constructor(scope: RunAiStopScope, message: string) {
    super(message);
    this.name = "RunAiReportCanceledError";
    this.scope = scope;
  }
}

function isRunAiReportCanceledError(error: unknown): error is RunAiReportCanceledError {
  return error instanceof RunAiReportCanceledError;
}

function mergeStopScope(
  prev: RunAiStopScope | undefined,
  next: RunAiStopScope
): RunAiStopScope {
  if (prev === "FULL" || next === "FULL") {
    return "FULL";
  }
  return "REPORT_ONLY";
}

function registerStopScope(runId: bigint, scope: RunAiStopScope) {
  const key = runId.toString();
  const merged = mergeStopScope(requestedStopScopes.get(key), scope);
  requestedStopScopes.set(key, merged);
  return merged;
}

function clearStopScope(runId: bigint) {
  requestedStopScopes.delete(runId.toString());
}

function setReportAbortController(runId: bigint, controller: AbortController | null) {
  const key = runId.toString();
  if (!controller) {
    reportGenerationAbortControllers.delete(key);
    return;
  }
  reportGenerationAbortControllers.set(key, controller);
}

function abortReportGeneration(runId: bigint) {
  const controller = reportGenerationAbortControllers.get(runId.toString());
  if (!controller) {
    return false;
  }
  if (!controller.signal.aborted) {
    controller.abort("manual-stop");
  }
  return true;
}

function shouldStopAtStage(scope: RunAiStopScope, stage: "STUDENT_SUMMARY" | "RUN_REPORT") {
  if (scope === "FULL") {
    return true;
  }
  return stage === "RUN_REPORT";
}

async function throwIfStopRequested(runId: bigint, stage: "STUDENT_SUMMARY" | "RUN_REPORT") {
  const scope = requestedStopScopes.get(runId.toString());
  if (!scope) {
    return;
  }
  if (!shouldStopAtStage(scope, stage)) {
    return;
  }

  const message =
    scope === "FULL" ? "AI 处理已被手动终止。" : "总结报告处理已被手动终止。";
  throw new RunAiReportCanceledError(scope, message);
}

let phaseTimingFieldsSupported: boolean | null = null;

function normalizeSummaryPrompt(template: string, contextJson: string) {
  if (template.includes("{{context_json}}")) {
    return template.replace(/\{\{\s*context_json\s*\}\}/g, contextJson);
  }
  return `${template}\n\n【结构化数据（JSON）】\n${contextJson}`;
}

function toDecimalNumber(value: Prisma.Decimal | number | string) {
  if (value instanceof Prisma.Decimal) {
    return Number(value.toString());
  }
  return Number(value);
}

function summarizeErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "Unknown error";
  return message.slice(0, 1000);
}

function normalizeTextLength(text: string) {
  return text.replace(/\s+/g, "").length;
}

function estimateTokenCount(text: string) {
  const normalized = text.replace(/\s+/g, "");
  return Math.max(1, Math.ceil(normalized.length / 3));
}

function normalizeSummarySnippet(input: string, maxLength: number) {
  return input.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function hasUnknownPhaseFieldError(message: string) {
  const hasPhaseKey =
    message.includes("studentPhaseStartedAt") ||
    message.includes("studentPhaseFinishedAt") ||
    message.includes("reportPhaseStartedAt") ||
    message.includes("reportPhaseFinishedAt");
  if (!hasPhaseKey) {
    return false;
  }

  return message.includes("Unknown field") || message.includes("Unknown argument");
}

function isUnknownPhaseFieldError(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }
  return hasUnknownPhaseFieldError(error.message);
}

function stripPhaseTimingFields<T extends Record<string, unknown>>(data: T): T {
  const normalized: Record<string, unknown> = {
    ...data,
  };
  for (const key of PHASE_TIMING_KEYS) {
    delete normalized[key];
  }
  return normalized as T;
}

function withPhaseTiming<T extends object>(
  value: T | null,
  phase?: Partial<PhaseTimingSnapshot>
): (T & PhaseTimingSnapshot) | null {
  if (!value) {
    return null;
  }
  return {
    ...value,
    ...EMPTY_PHASE_TIMING,
    ...(phase ?? {}),
  };
}

async function withPhaseTimingFallback<T>(
  withPhaseFields: () => Promise<T>,
  withoutPhaseFields: () => Promise<T>
) {
  if (phaseTimingFieldsSupported === false) {
    return withoutPhaseFields();
  }

  try {
    const result = await withPhaseFields();
    phaseTimingFieldsSupported = true;
    return result;
  } catch (error) {
    if (!isUnknownPhaseFieldError(error)) {
      throw error;
    }
    phaseTimingFieldsSupported = false;
    return withoutPhaseFields();
  }
}

async function loadRunCandidates(runId: bigint) {
  return prisma.statTaskResult.findMany({
    where: {
      runId,
      isCandidate: true,
    },
    include: {
      student: {
        select: {
          studentNo: true,
          name: true,
          collegeCode: true,
          collegeName: true,
          majorName: true,
          grade: true,
          className: true,
        },
      },
    },
    orderBy: [{ avgDailyAmount: "asc" }, { avgMonthlyTxnCount: "desc" }],
  });
}

async function loadRunMeta(runId: bigint) {
  return prisma.statTaskRun.findUnique({
    where: {
      id: runId,
    },
    include: {
      task: {
        include: {
          rule: {
            include: {
              conditions: true,
            },
          },
        },
      },
    },
  });
}

async function loadCachedStudentSummaries(runId: bigint, studentNos: string[]) {
  if (studentNos.length === 0) {
    return [] as Array<{ studentNo: string; summaryText: string }>;
  }

  return prisma.statRunStudentSummary.findMany({
    where: {
      runId,
      studentNo: {
        in: studentNos,
      },
    },
    select: {
      studentNo: true,
      summaryText: true,
    },
  });
}

function buildReportContext(input: {
  run: NonNullable<Awaited<ReturnType<typeof loadRunMeta>>>;
  candidates: Awaited<ReturnType<typeof loadRunCandidates>>;
  successfulStudentSummaries: Array<{
    studentNo: string;
    summary: string;
  }>;
  failedStudentNos: string[];
  sampleLimit?: number;
}) {
  const sampleLimit = input.sampleLimit ?? 200;

  const byStudentSummary = new Map(
    input.successfulStudentSummaries.map((item) => [item.studentNo, item.summary])
  );

  const candidates = input.candidates.map((item) => ({
    studentNo: item.student.studentNo,
    name: item.student.name,
    collegeName: item.student.collegeName,
    majorName: item.student.majorName,
    grade: item.student.grade,
    className: item.student.className,
    totalTxnCount: item.totalTxnCount,
    totalAmount: toDecimalNumber(item.totalAmount),
    consumeDays: item.consumeDays,
    avgMonthlyTxnCount: toDecimalNumber(item.avgMonthlyTxnCount),
    avgDailyAmount: toDecimalNumber(item.avgDailyAmount),
  }));

  const byCollege = new Map<string, { collegeName: string; candidates: number }>();
  for (const row of candidates) {
    const key = row.collegeName || "UNKNOWN";
    const current = byCollege.get(key) ?? { collegeName: key, candidates: 0 };
    current.candidates += 1;
    byCollege.set(key, current);
  }

  const byGrade = new Map<string, { grade: string; candidates: number }>();
  for (const row of candidates) {
    const key = row.grade || "UNKNOWN";
    const current = byGrade.get(key) ?? { grade: key, candidates: 0 };
    current.candidates += 1;
    byGrade.set(key, current);
  }

  const sortedByAvgDailyAmount = [...candidates].sort(
    (left, right) => left.avgDailyAmount - right.avgDailyAmount
  );

  const amountTotal = candidates.reduce((sum, row) => sum + row.totalAmount, 0);
  const txnTotal = candidates.reduce((sum, row) => sum + row.totalTxnCount, 0);
  const consumeDaysTotal = candidates.reduce((sum, row) => sum + row.consumeDays, 0);
  const avgDailyAmountMean =
    candidates.length > 0
      ? Number((candidates.reduce((sum, row) => sum + row.avgDailyAmount, 0) / candidates.length).toFixed(2))
      : 0;
  const avgMonthlyTxnCountMean =
    candidates.length > 0
      ? Number((
          candidates.reduce((sum, row) => sum + row.avgMonthlyTxnCount, 0) / candidates.length
        ).toFixed(2))
      : 0;

  const sampleStudents = sortedByAvgDailyAmount.slice(0, sampleLimit).map((student) => ({
    ...student,
    summaryExcerpt: normalizeSummarySnippet(
      byStudentSummary.get(student.studentNo) ?? "",
      REPORT_SAMPLE_SUMMARY_EXCERPT_LENGTH
    ),
  }));

  const fullSummaryTable = candidates.map((student) => ({
    ...student,
    summaryExcerpt: normalizeSummarySnippet(
      byStudentSummary.get(student.studentNo) ?? "",
      REPORT_SUMMARY_EXCERPT_LENGTH
    ),
  }));

  return {
    run: {
      runId: input.run.id.toString(),
      runNo: input.run.runNo,
      status: input.run.status,
      startedAt: input.run.startedAt,
      finishedAt: input.run.finishedAt,
      task: {
        taskId: input.run.task.id.toString(),
        taskName: input.run.task.taskName,
        startDate: input.run.task.startDate,
        endDate: input.run.task.endDate,
      },
      rule: {
        ruleId: input.run.task.rule.id.toString(),
        ruleName: input.run.task.rule.name,
        conditions: input.run.task.rule.conditions.map((condition) => ({
          metricKey: condition.metricKey,
          operator: condition.operator,
          thresholdValue: toDecimalNumber(condition.thresholdValue),
          logicGroup: condition.logicGroup,
        })),
      },
    },
    candidates: {
      total: candidates.length,
      successSummaryCount: input.successfulStudentSummaries.length,
      failedSummaryCount: input.failedStudentNos.length,
      totalTxnCount: txnTotal,
      totalAmount: Number(amountTotal.toFixed(2)),
      totalConsumeDays: consumeDaysTotal,
      avgDailyAmountMean,
      avgMonthlyTxnCountMean,
      byCollege: [...byCollege.values()].sort((left, right) => right.candidates - left.candidates),
      byGrade: [...byGrade.values()].sort((left, right) => right.candidates - left.candidates),
      failedStudentNos: input.failedStudentNos,
      // 全量候选名单，供批次报告模型做整体分析与名单复核。
      fullCandidateList: candidates,
      // 全量候选+个人总结摘要（逐人），避免上下文超长导致模型返回失败。
      fullSummaryTable,
      sampleStudents,
    },
  };
}

async function generateRunReportWithRetry(input: {
  apiBaseUrl: string;
  apiKey: string;
  modelId: string;
  promptText: string;
  abortSignal?: AbortSignal;
}) {
  let attempts = 0;
  let bestText = "";
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let usageAvailable = true;

  while (attempts < 2) {
    const isRetry = attempts > 0;
    const retryPrompt = `${input.promptText}\n\n【补充硬性要求】\n上一次输出内容长度不足，请输出不少于 1000 字的“批次综合分析”正文。必须是完整段落，不要只给提纲。`;
    const generation = await generateWithOpenAICompatibleGateway({
      apiBaseUrl: input.apiBaseUrl,
      apiKey: input.apiKey,
      modelId: input.modelId,
      prompt: isRetry ? retryPrompt : input.promptText,
      temperature: 0.2,
      maxOutputTokens: 3200,
      abortSignal: input.abortSignal,
    });

    const text = generation.text.trim();
    totalInputTokens += generation.usage.inputTokens;
    totalOutputTokens += generation.usage.outputTokens;
    usageAvailable = usageAvailable && generation.usage.usageAvailable;

    if (text.length > bestText.length) {
      bestText = text;
    }

    if (normalizeTextLength(text) >= MIN_REPORT_TEXT_LENGTH) {
      return {
        text,
        usage: {
          inputTokens: totalInputTokens,
          outputTokens: totalOutputTokens,
          totalTokens: totalInputTokens + totalOutputTokens,
          usageAvailable,
        },
      };
    }

    attempts += 1;
  }

  return {
    text: bestText,
    usage: {
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens: totalInputTokens + totalOutputTokens,
      usageAvailable,
    },
  };
}

async function upsertRunAiReport(
  runId: bigint,
  data: Omit<Prisma.StatRunAiReportUncheckedCreateInput, "runId">,
  update: Prisma.StatRunAiReportUncheckedUpdateInput
) {
  return withPhaseTimingFallback(
    () =>
      prisma.statRunAiReport.upsert({
        where: {
          runId,
        },
        create: {
          runId,
          ...data,
        },
        update,
      }),
    () =>
      prisma.statRunAiReport.upsert({
        where: {
          runId,
        },
        create: {
          runId,
          ...(stripPhaseTimingFields({
            ...data,
          }) as Omit<Prisma.StatRunAiReportUncheckedCreateInput, "runId">),
        },
        update: stripPhaseTimingFields({
          ...update,
        }) as Prisma.StatRunAiReportUncheckedUpdateInput,
      })
  );
}

async function updateRunAiReport(
  runId: bigint,
  data: Prisma.StatRunAiReportUncheckedUpdateInput
) {
  return withPhaseTimingFallback(
    () =>
      prisma.statRunAiReport.update({
        where: {
          runId,
        },
        data,
      }),
    () =>
      prisma.statRunAiReport.update({
        where: {
          runId,
        },
        data: stripPhaseTimingFields({
          ...data,
        }) as Prisma.StatRunAiReportUncheckedUpdateInput,
      })
  );
}

async function loadExistingAiReportForTrigger(runId: bigint) {
  return withPhaseTimingFallback(
    async () => {
      const report = await prisma.statRunAiReport.findUnique({
        where: {
          runId,
        },
        select: {
          status: true,
          reportText: true,
          studentInputTokens: true,
          studentOutputTokens: true,
          studentPhaseStartedAt: true,
          studentPhaseFinishedAt: true,
          reportPhaseStartedAt: true,
          reportPhaseFinishedAt: true,
        },
      });
      return withPhaseTiming(report, report ?? undefined);
    },
    async () => {
      const report = await prisma.statRunAiReport.findUnique({
        where: {
          runId,
        },
        select: {
          status: true,
          reportText: true,
          studentInputTokens: true,
          studentOutputTokens: true,
        },
      });
      return withPhaseTiming(report);
    }
  );
}

async function loadAiReportPhaseTiming(runId: bigint) {
  return withPhaseTimingFallback(
    async () => {
      const report = await prisma.statRunAiReport.findUnique({
        where: {
          runId,
        },
        select: {
          studentPhaseStartedAt: true,
          studentPhaseFinishedAt: true,
          reportPhaseStartedAt: true,
          reportPhaseFinishedAt: true,
        },
      });
      return withPhaseTiming(report, report ?? undefined);
    },
    async () => {
      const report = await prisma.statRunAiReport.findUnique({
        where: {
          runId,
        },
        select: {
          runId: true,
        },
      });
      return withPhaseTiming(report);
    }
  );
}

async function loadAiReportCurrentProcessingSeed(runId: bigint) {
  return withPhaseTimingFallback(
    async () => {
      const report = await prisma.statRunAiReport.findUnique({
        where: {
          runId,
        },
        select: {
          studentInputTokens: true,
          studentOutputTokens: true,
          studentPhaseStartedAt: true,
          studentPhaseFinishedAt: true,
        },
      });
      return withPhaseTiming(report, report ?? undefined);
    },
    async () => {
      const report = await prisma.statRunAiReport.findUnique({
        where: {
          runId,
        },
        select: {
          studentInputTokens: true,
          studentOutputTokens: true,
        },
      });
      return withPhaseTiming(report);
    }
  );
}

export async function ensureRunAiReportSkipped(input: { runId: bigint; requestedBy?: string | null }) {
  await upsertRunAiReport(
    input.runId,
    {
      status: RunAiReportStatus.SKIPPED,
      requestedBy: input.requestedBy ?? null,
      totalCandidates: 0,
      processedCount: 0,
      successCount: 0,
      failureCount: 0,
      startedAt: null,
      finishedAt: new Date(),
      studentPhaseStartedAt: null,
      studentPhaseFinishedAt: null,
      reportPhaseStartedAt: null,
      reportPhaseFinishedAt: null,
    },
    {
      status: RunAiReportStatus.SKIPPED,
      requestedBy: input.requestedBy ?? undefined,
      totalCandidates: 0,
      processedCount: 0,
      successCount: 0,
      failureCount: 0,
      startedAt: null,
      finishedAt: new Date(),
      studentPhaseStartedAt: null,
      studentPhaseFinishedAt: null,
      reportPhaseStartedAt: null,
      reportPhaseFinishedAt: null,
      errorMessage: null,
    }
  );
}

export async function requestRunAiReportStop(input: {
  runId: bigint;
  scope: RunAiStopScope;
  requestedBy?: string | null;
}) {
  const report = await getRunAiReport(input.runId);
  if (!report) {
    return {
      accepted: false,
      reason: "not_started",
    } as const;
  }

  if (
    report.status !== RunAiReportStatus.QUEUED &&
    report.status !== RunAiReportStatus.PROCESSING
  ) {
    return {
      accepted: false,
      reason: "not_processing",
      status: report.status,
    } as const;
  }

  const mergedScope = registerStopScope(input.runId, input.scope);
  const stopRequestedAt = new Date();
  if (shouldStopAtStage(mergedScope, "RUN_REPORT")) {
    abortReportGeneration(input.runId);
  }

  if (report.status === RunAiReportStatus.QUEUED && mergedScope === "FULL") {
    await updateRunAiReport(input.runId, {
      status: RunAiReportStatus.CANCELED,
      requestedBy: input.requestedBy ?? undefined,
      finishedAt: stopRequestedAt,
      errorMessage: "AI 处理已在排队阶段被手动终止。",
    });
    return {
      accepted: true,
      status: RunAiReportStatus.CANCELED,
      scope: mergedScope,
    } as const;
  }

  const immediateCancelData: Prisma.StatRunAiReportUncheckedUpdateInput = {
    status: RunAiReportStatus.CANCELED,
    requestedBy: input.requestedBy ?? undefined,
    finishedAt: stopRequestedAt,
    errorMessage:
      mergedScope === "FULL" ? "AI 处理已被手动终止。" : "总结报告处理已被手动终止。",
  };

  if (report.reportPhaseStartedAt && !report.reportPhaseFinishedAt) {
    immediateCancelData.reportPhaseFinishedAt = stopRequestedAt;
  }
  if (mergedScope === "FULL" && report.studentPhaseStartedAt && !report.studentPhaseFinishedAt) {
    immediateCancelData.studentPhaseFinishedAt = stopRequestedAt;
  }

  await updateRunAiReport(input.runId, immediateCancelData);

  return {
    accepted: true,
    status: RunAiReportStatus.CANCELED,
    scope: mergedScope,
  } as const;
}

export async function triggerRunAiReportProcessing(input: TriggerRunAiReportInput) {
  const mode = input.mode ?? "FULL";
  const runIdText = input.runId.toString();
  if (processingRunIds.has(runIdText)) {
    return {
      accepted: false,
      reason: "processing",
    } as const;
  }

  clearStopScope(input.runId);

  const existingReport = await loadExistingAiReportForTrigger(input.runId);

  if (
    !input.force &&
    existingReport &&
    (existingReport.status === RunAiReportStatus.SUCCESS ||
      existingReport.status === RunAiReportStatus.PARTIAL) &&
    existingReport.reportText?.trim()
  ) {
    return {
      accepted: true,
      status: existingReport.status,
      reason: "cached",
    } as const;
  }

  const candidateCount = await prisma.statTaskResult.count({
    where: {
      runId: input.runId,
      isCandidate: true,
    },
  });

  if (candidateCount === 0) {
    await ensureRunAiReportSkipped({
      runId: input.runId,
      requestedBy: input.requestedBy,
    });
    return {
      accepted: true,
      status: RunAiReportStatus.SKIPPED,
    } as const;
  }

  await upsertRunAiReport(
    input.runId,
    {
      status: RunAiReportStatus.QUEUED,
      requestedBy: input.requestedBy ?? null,
      totalCandidates: candidateCount,
      processedCount: 0,
      successCount: 0,
      failureCount: 0,
      failedStudentNos: [],
      startedAt: null,
      finishedAt: null,
      studentPhaseStartedAt:
        mode === "REPORT_ONLY" ? existingReport?.studentPhaseStartedAt ?? null : null,
      studentPhaseFinishedAt:
        mode === "REPORT_ONLY" ? existingReport?.studentPhaseFinishedAt ?? null : null,
      reportPhaseStartedAt: null,
      reportPhaseFinishedAt: null,
      reportText: null,
      studentInputTokens:
        mode === "REPORT_ONLY" ? existingReport?.studentInputTokens ?? 0 : 0,
      studentOutputTokens:
        mode === "REPORT_ONLY" ? existingReport?.studentOutputTokens ?? 0 : 0,
      reportInputTokens: 0,
      reportOutputTokens: 0,
      totalTokens: 0,
      errorMessage: null,
    },
    {
      status: RunAiReportStatus.QUEUED,
      requestedBy: input.requestedBy ?? undefined,
      totalCandidates: candidateCount,
      processedCount: 0,
      successCount: 0,
      failureCount: 0,
      failedStudentNos: [],
      startedAt: null,
      finishedAt: null,
      studentPhaseStartedAt:
        mode === "REPORT_ONLY" ? existingReport?.studentPhaseStartedAt ?? undefined : null,
      studentPhaseFinishedAt:
        mode === "REPORT_ONLY" ? existingReport?.studentPhaseFinishedAt ?? undefined : null,
      reportPhaseStartedAt: null,
      reportPhaseFinishedAt: null,
      reportText: null,
      reportModelId: null,
      reportPromptHash: null,
      reportContextHash: null,
      studentInputTokens:
        mode === "REPORT_ONLY" ? existingReport?.studentInputTokens ?? 0 : 0,
      studentOutputTokens:
        mode === "REPORT_ONLY" ? existingReport?.studentOutputTokens ?? 0 : 0,
      reportInputTokens: 0,
      reportOutputTokens: 0,
      totalTokens: 0,
      errorMessage: null,
    }
  );

  processingRunIds.add(runIdText);
  void processRunAiReport(input)
    .catch(async (error) => {
      const finishedAt = new Date();
      const existing = await loadAiReportPhaseTiming(input.runId);
      const canceled = isRunAiReportCanceledError(error);

      const data: Prisma.StatRunAiReportUncheckedUpdateInput = {
        status: canceled ? RunAiReportStatus.CANCELED : RunAiReportStatus.FAILED,
        errorMessage: canceled ? error.message : summarizeErrorMessage(error),
        finishedAt,
      };
      if (existing?.studentPhaseStartedAt && !existing.studentPhaseFinishedAt) {
        data.studentPhaseFinishedAt = finishedAt;
      }
      if (existing?.reportPhaseStartedAt && !existing.reportPhaseFinishedAt) {
        data.reportPhaseFinishedAt = finishedAt;
      }

      await updateRunAiReport(input.runId, data);
    })
    .finally(() => {
      processingRunIds.delete(runIdText);
      clearStopScope(input.runId);
    });

  return {
    accepted: true,
    status: RunAiReportStatus.QUEUED,
  } as const;
}

async function processRunAiReport(input: TriggerRunAiReportInput) {
  const mode = input.mode ?? "FULL";
  const run = await loadRunMeta(input.runId);
  if (!run) {
    throw new Error("Run not found.");
  }

  const candidates = await loadRunCandidates(input.runId);
  if (candidates.length === 0) {
    await ensureRunAiReportSkipped({
      runId: input.runId,
      requestedBy: input.requestedBy,
    });
    return;
  }

  await throwIfStopRequested(
    input.runId,
    mode === "REPORT_ONLY" ? "RUN_REPORT" : "STUDENT_SUMMARY"
  );

  const currentReport = await loadAiReportCurrentProcessingSeed(input.runId);

  const processingStartedAt = new Date();
  await updateRunAiReport(input.runId, {
    status: RunAiReportStatus.PROCESSING,
    startedAt: processingStartedAt,
    finishedAt: null,
    errorMessage: null,
    totalCandidates: candidates.length,
    processedCount: mode === "REPORT_ONLY" ? candidates.length : 0,
    successCount: 0,
    failureCount: 0,
    failedStudentNos: [],
    studentPhaseStartedAt:
      mode === "FULL" ? processingStartedAt : currentReport?.studentPhaseStartedAt ?? null,
    studentPhaseFinishedAt:
      mode === "FULL" ? null : currentReport?.studentPhaseFinishedAt ?? null,
    reportPhaseStartedAt: null,
    reportPhaseFinishedAt: null,
    reportText: null,
  });

  const successfulStudentSummaries: Array<{ studentNo: string; summary: string }> = [];
  const failedStudentNos: string[] = [];
  let studentInputTokens = mode === "REPORT_ONLY" ? currentReport?.studentInputTokens ?? 0 : 0;
  let studentOutputTokens = mode === "REPORT_ONLY" ? currentReport?.studentOutputTokens ?? 0 : 0;

  if (mode === "FULL") {
    for (const candidate of candidates) {
      await throwIfStopRequested(input.runId, "STUDENT_SUMMARY");
      try {
        const result = await generateRunStudentSummary({
          runId: input.runId,
          studentNo: candidate.studentNo,
          force: input.force,
          triggerSource: input.triggerSource,
        });

        successfulStudentSummaries.push({
          studentNo: candidate.studentNo,
          summary: result.summary,
        });

        if (result.usage) {
          studentInputTokens += result.usage.inputTokens;
          studentOutputTokens += result.usage.outputTokens;
        }
      } catch {
        failedStudentNos.push(candidate.studentNo);
      }

      const processedCount = successfulStudentSummaries.length + failedStudentNos.length;
      await prisma.statRunAiReport.update({
        where: {
          runId: input.runId,
        },
        data: {
          processedCount,
          successCount: successfulStudentSummaries.length,
          failureCount: failedStudentNos.length,
          failedStudentNos,
          studentInputTokens,
          studentOutputTokens,
          totalTokens: studentInputTokens + studentOutputTokens,
        },
      });
    }
  } else {
    const studentNos = candidates.map((candidate) => candidate.studentNo);
    const cachedSummaries = await loadCachedStudentSummaries(input.runId, studentNos);
    const cachedSummaryMap = new Map(
      cachedSummaries
        .filter((item) => item.summaryText.trim())
        .map((item) => [item.studentNo, item.summaryText])
    );

    for (const studentNo of studentNos) {
      const summaryText = cachedSummaryMap.get(studentNo);
      if (summaryText) {
        successfulStudentSummaries.push({
          studentNo,
          summary: summaryText,
        });
      } else {
        failedStudentNos.push(studentNo);
      }
    }

    await prisma.statRunAiReport.update({
      where: {
        runId: input.runId,
      },
      data: {
        processedCount: candidates.length,
        successCount: successfulStudentSummaries.length,
        failureCount: failedStudentNos.length,
        failedStudentNos,
        studentInputTokens,
        studentOutputTokens,
        totalTokens: studentInputTokens + studentOutputTokens,
      },
    });
  }

  const reportPhaseStartedAt = new Date();
  await throwIfStopRequested(input.runId, "RUN_REPORT");
  await updateRunAiReport(input.runId, {
    studentPhaseFinishedAt:
      mode === "FULL" ? reportPhaseStartedAt : currentReport?.studentPhaseFinishedAt ?? null,
    reportPhaseStartedAt,
    reportPhaseFinishedAt: null,
  });

  const connection = await resolveLlmConnection({});
  const reportModelId = connection.reportModelId?.trim();
  if (!reportModelId) {
    throw new Error("请先在模型配置中选择批次汇总模型。");
  }

  const runReportPrompt = connection.runReportPrompt.trim();
  if (!runReportPrompt) {
    throw new Error("请先在模型配置中填写批次汇总报告 Prompt。");
  }

  const contextPayload = buildReportContext({
    run,
    candidates,
    successfulStudentSummaries,
    failedStudentNos,
    sampleLimit: 200,
  });
  const contextJson = JSON.stringify(contextPayload, null, 2);

  const reportPromptText = normalizeSummaryPrompt(runReportPrompt, contextJson);
  const reportPromptHash = sha256Hex(
    JSON.stringify({
      reportModelId,
      runReportPrompt,
    })
  );
  const reportContextHash = sha256Hex(contextJson);
  const estimatedReportInputTokens = estimateTokenCount(reportPromptText);

  await updateRunAiReport(input.runId, {
    reportInputTokens: estimatedReportInputTokens,
    reportOutputTokens: 0,
    totalTokens: studentInputTokens + studentOutputTokens + estimatedReportInputTokens,
  });

  const reportAbortController = new AbortController();
  setReportAbortController(input.runId, reportAbortController);
  let reportGeneration;
  try {
    reportGeneration = await generateRunReportWithRetry({
      apiBaseUrl: connection.apiBaseUrl,
      apiKey: connection.apiKey,
      modelId: reportModelId,
      promptText: reportPromptText,
      abortSignal: reportAbortController.signal,
    });
  } catch (error) {
    await throwIfStopRequested(input.runId, "RUN_REPORT");
    throw error;
  } finally {
    setReportAbortController(input.runId, null);
  }
  await throwIfStopRequested(input.runId, "RUN_REPORT");

  const reportText = reportGeneration.text.trim();
  if (!reportText) {
    const likelyContextOverflow =
      reportGeneration.usage.inputTokens >= REPORT_CONTEXT_TOKEN_WARNING_THRESHOLD ||
      estimatedReportInputTokens >= REPORT_CONTEXT_TOKEN_WARNING_THRESHOLD;
    if (likelyContextOverflow) {
      throw new Error(
        `批次报告生成失败：输入上下文可能过长（约 ${reportGeneration.usage.inputTokens} tokens），请缩小样本后重试。`
      );
    }
    throw new Error("批次报告模型返回为空，请稍后重试。");
  }

  const reportPhaseFinishedAt = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.llmUsageLog.create({
      data: {
        runId: input.runId,
        callType: LlmUsageCallType.RUN_REPORT,
        triggerSource: input.triggerSource,
        modelId: reportModelId,
        inputTokens: reportGeneration.usage.inputTokens,
        outputTokens: reportGeneration.usage.outputTokens,
        totalTokens: reportGeneration.usage.totalTokens,
        usageAvailable: reportGeneration.usage.usageAvailable,
      },
    });

    const updateData: Prisma.StatRunAiReportUncheckedUpdateInput = {
      status: failedStudentNos.length > 0 ? RunAiReportStatus.PARTIAL : RunAiReportStatus.SUCCESS,
      processedCount: candidates.length,
      successCount: successfulStudentSummaries.length,
      failureCount: failedStudentNos.length,
      failedStudentNos,
      reportModelId,
      reportPromptHash,
      reportContextHash,
      reportText,
      studentInputTokens,
      studentOutputTokens,
      reportInputTokens: reportGeneration.usage.inputTokens,
      reportOutputTokens: reportGeneration.usage.outputTokens,
      totalTokens:
        studentInputTokens +
        studentOutputTokens +
        reportGeneration.usage.inputTokens +
        reportGeneration.usage.outputTokens,
      reportPhaseFinishedAt,
      finishedAt: reportPhaseFinishedAt,
      errorMessage: null,
    };

    const normalizedUpdateData =
      phaseTimingFieldsSupported === false
        ? (stripPhaseTimingFields({
            ...updateData,
          }) as Prisma.StatRunAiReportUncheckedUpdateInput)
        : updateData;

    await tx.statRunAiReport.update({
      where: {
        runId: input.runId,
      },
      data: normalizedUpdateData,
    });
  });
}

export async function getRunAiReport(runId: bigint) {
  return prisma.statRunAiReport.findUnique({
    where: {
      runId,
    },
  });
}
