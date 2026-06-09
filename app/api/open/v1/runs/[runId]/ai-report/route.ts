import { RunAiReportStatus } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit";
import {
  isEmptyCollegeScope,
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import {
  buildCollegeRunReportSnapshot,
  buildCollegeRunReportText,
} from "@/lib/college-run-report";
import { getApiViewerFromToken } from "@/lib/open-api-auth";
import { getRunAiReport } from "@/lib/run-ai-report";
import { prisma } from "@/lib/prisma";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ runId: string }>;
};

function resolvePhase(input: {
  status: "NOT_STARTED" | RunAiReportStatus;
  processedCount: number;
  totalCandidates: number;
}) {
  if (input.status === "NOT_STARTED") {
    return "NOT_STARTED" as const;
  }
  if (input.status === RunAiReportStatus.QUEUED) {
    return "QUEUED" as const;
  }
  if (input.status === RunAiReportStatus.PROCESSING) {
    return input.processedCount < input.totalCandidates
      ? ("STUDENT_SUMMARY" as const)
      : ("RUN_REPORT" as const);
  }
  if (input.status === RunAiReportStatus.SUCCESS || input.status === RunAiReportStatus.PARTIAL) {
    return "COMPLETED" as const;
  }
  if (input.status === RunAiReportStatus.SKIPPED) {
    return "SKIPPED" as const;
  }
  if (input.status === RunAiReportStatus.CANCELED) {
    return "CANCELED" as const;
  }
  if (input.status === RunAiReportStatus.FAILED) {
    return "FAILED" as const;
  }
  return "NOT_STARTED" as const;
}

function toDurationMs(
  startedAt?: Date | null,
  finishedAt?: Date | null,
  isRunning = false
) {
  if (!startedAt) {
    return null;
  }

  const start = startedAt.getTime();
  const end = finishedAt ? finishedAt.getTime() : isRunning ? Date.now() : null;
  if (!Number.isFinite(start) || end === null || !Number.isFinite(end)) {
    return null;
  }
  return Math.max(0, end - start);
}

function sumDurationMs(
  left?: number | null,
  right?: number | null
) {
  const normalizedLeft = typeof left === "number" ? left : null;
  const normalizedRight = typeof right === "number" ? right : null;
  if (normalizedLeft === null && normalizedRight === null) {
    return null;
  }
  return (normalizedLeft ?? 0) + (normalizedRight ?? 0);
}

function sanitizeAiReportRouteError(error: unknown, fallback: string) {
  if (!(error instanceof Error)) {
    return fallback;
  }

  const message = error.message;
  if (message.includes("runId")) {
    return message;
  }

  const isPhaseFieldMismatch =
    (message.includes("studentPhaseStartedAt") ||
      message.includes("studentPhaseFinishedAt") ||
      message.includes("reportPhaseStartedAt") ||
      message.includes("reportPhaseFinishedAt")) &&
    (message.includes("Unknown field") || message.includes("Unknown argument"));
  if (isPhaseFieldMismatch) {
    return "AI 处理服务正在加载最新配置，请稍后重试。";
  }

  return message;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await getApiViewerFromToken(request, "runs.read");
    if (!auth.ok) {
      return fail(auth.message, auth.status);
    }
    const viewer = auth.viewer;
    const scope = resolveViewerAccessScope(viewer);

    const { runId } = await context.params;
    const parsedRunId = parseBigIntParam(runId, "runId");
    const scopedRunAccess = await resolveScopedRunAccess({
      scope,
      requestedRunId: parsedRunId,
    });
    if (scope.isCollegeRestricted && scopedRunAccess.reason !== "OK") {
      return fail("Run not found.", 404);
    }
    if (scope.isCollegeRestricted && isEmptyCollegeScope(scope)) {
      return fail("当前账号未绑定学院范围。", 400);
    }

    const [run, reportRaw, latestStudentSummary, modelConfig] = await Promise.all([
      prisma.statTaskRun.findUnique({
        where: {
          id: parsedRunId,
        },
        select: {
          id: true,
          runNo: true,
          task: {
            select: {
              taskName: true,
              startDate: true,
              endDate: true,
            },
          },
        },
      }),
      getRunAiReport(parsedRunId),
      prisma.statRunStudentSummary.findFirst({
        where: {
          runId: parsedRunId,
        },
        orderBy: {
          generatedAt: "desc",
        },
        select: {
          modelId: true,
        },
      }),
      prisma.llmModelConfig.findFirst({
        where: {
          singletonKey: "default",
        },
        select: {
          selectedModelId: true,
          reportModelId: true,
        },
      }),
    ]);

    if (!run) {
      return fail("Run not found.", 404);
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "open_api_run_ai_report",
      resourceId: parsedRunId.toString(),
      requestPayload: {
        authMode: viewer.authMode,
        tokenId: viewer.tokenId,
        scope: "runs.read",
      },
      request,
    });

    let report = reportRaw;
    if (
      report &&
      (report.status === RunAiReportStatus.QUEUED || report.status === RunAiReportStatus.PROCESSING) &&
      report.finishedAt
    ) {
      const inferredStatus = report.errorMessage?.includes("终止")
        ? RunAiReportStatus.CANCELED
        : RunAiReportStatus.FAILED;
      report = await prisma.statRunAiReport.update({
        where: { runId: parsedRunId },
        data: { status: inferredStatus },
      });
    }

    const scopedSnapshot = scope.isCollegeRestricted
      ? await buildCollegeRunReportSnapshot({
          runId: parsedRunId,
          collegeCodes: scope.collegeCodes,
        })
      : null;

    const status = report?.status ?? "NOT_STARTED";
    const totalCandidates = scopedSnapshot?.candidateCount ?? report?.totalCandidates ?? 0;
    const isAiReportReady =
      Boolean(report?.reportText?.trim()) &&
      (status === RunAiReportStatus.SUCCESS || status === RunAiReportStatus.PARTIAL);
    const processedCount = scope.isCollegeRestricted
      ? isAiReportReady
        ? scopedSnapshot?.candidateCount ?? 0
        : 0
      : report?.processedCount ?? 0;
    const phase = resolvePhase({
      status,
      processedCount,
      totalCandidates,
    });
    const personalProgressTotal = totalCandidates;
    const personalProgressDone = Math.min(totalCandidates, processedCount);
    const summaryProgressTotal = status === RunAiReportStatus.SKIPPED ? 0 : totalCandidates > 0 ? 1 : 0;
    const summaryProgressDone =
      summaryProgressTotal === 0
        ? 0
        : report?.reportPhaseFinishedAt ||
            status === RunAiReportStatus.SUCCESS ||
            status === RunAiReportStatus.PARTIAL ||
            status === RunAiReportStatus.FAILED ||
            status === RunAiReportStatus.CANCELED
          ? 1
          : 0;
    const personalSuccessCount = scope.isCollegeRestricted
      ? isAiReportReady
        ? scopedSnapshot?.candidateCount ?? 0
        : 0
      : report?.successCount ?? 0;
    const personalFailureCount = scope.isCollegeRestricted ? 0 : report?.failureCount ?? 0;
    const summarySuccessCount =
      summaryProgressTotal > 0 &&
      (status === RunAiReportStatus.SUCCESS || status === RunAiReportStatus.PARTIAL)
        ? 1
        : 0;
    const summaryFailureCount =
      summaryProgressTotal > 0 &&
      (status === RunAiReportStatus.FAILED || status === RunAiReportStatus.CANCELED)
        ? 1
        : 0;
    const successCount = personalSuccessCount + summarySuccessCount;
    const failureCount = personalFailureCount + summaryFailureCount;
    const studentModelId = latestStudentSummary?.modelId ?? modelConfig?.selectedModelId ?? null;
    const summaryModelId = report?.reportModelId ?? modelConfig?.reportModelId ?? null;
    const personalTokens = scope.isCollegeRestricted
      ? 0
      : (report?.studentInputTokens ?? 0) + (report?.studentOutputTokens ?? 0);
    const summaryTokens = scope.isCollegeRestricted
      ? 0
      : (report?.reportInputTokens ?? 0) + (report?.reportOutputTokens ?? 0);
    const personalDurationMs = toDurationMs(
      report?.studentPhaseStartedAt,
      report?.studentPhaseFinishedAt,
      phase === "STUDENT_SUMMARY"
    );
    const summaryDurationMs = toDurationMs(
      report?.reportPhaseStartedAt,
      report?.reportPhaseFinishedAt,
      phase === "RUN_REPORT"
    );
    const totalDurationMs = sumDurationMs(personalDurationMs, summaryDurationMs);
    const scopedReportText =
      scope.isCollegeRestricted && scopedSnapshot && isAiReportReady
        ? buildCollegeRunReportText({
            runNo: run.runNo,
            taskName: run.task.taskName,
            taskStartDate: run.task.startDate.toISOString().slice(0, 10),
            taskEndDate: run.task.endDate.toISOString().slice(0, 10),
            collegeCodes: scope.collegeCodes,
            snapshot: scopedSnapshot,
          })
        : null;

    return ok({
      runId: run.id.toString(),
      runNo: run.runNo,
      taskName: run.task.taskName,
      taskStartDate: run.task.startDate,
      taskEndDate: run.task.endDate,
      status,
      phase,
      totalCandidates,
      processedCount,
      personalProgressDone,
      personalProgressTotal,
      summaryProgressDone,
      summaryProgressTotal,
      personalSuccessCount,
      personalFailureCount,
      summarySuccessCount,
      summaryFailureCount,
      successCount,
      failureCount,
      failedStudentNos:
        scope.isCollegeRestricted
          ? []
          : Array.isArray(report?.failedStudentNos)
            ? report?.failedStudentNos
            : [],
      studentModelId,
      summaryModelId,
      reportModelId: summaryModelId,
      reportText: scope.isCollegeRestricted ? scopedReportText : report?.reportText ?? null,
      personalTokens,
      summaryTokens,
      personalDurationMs,
      summaryDurationMs,
      totalDurationMs,
      startedAt: report?.startedAt ?? null,
      finishedAt: report?.finishedAt ?? null,
      requestedBy: report?.requestedBy ?? null,
      errorMessage: report?.errorMessage ?? null,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("runId")) {
      return fail(error.message, 400);
    }

    return fail(sanitizeAiReportRouteError(error, "Failed to load run AI report."), 500);
  }
}
