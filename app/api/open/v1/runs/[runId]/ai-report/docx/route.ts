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
import { prisma } from "@/lib/prisma";
import { buildRunAiReportDocx } from "@/lib/run-ai-report-docx";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";
import { fail, parseBigIntParam } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ runId: string }>;
};

function normalizeDateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await getApiViewerFromToken(request, "download.read");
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

    const run = await prisma.statTaskRun.findUnique({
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
        aiReport: true,
      },
    });

    if (!run) {
      return fail("Run not found.", 404);
    }

    const aiReport = run.aiReport;
    if (
      !aiReport ||
      !aiReport.reportText?.trim() ||
      (aiReport.status !== RunAiReportStatus.SUCCESS &&
        aiReport.status !== RunAiReportStatus.PARTIAL)
    ) {
      return fail("当前批次暂无可下载的 AI 总结报告。", 400);
    }

    let docx: Buffer;
    if (scope.isCollegeRestricted) {
      const snapshot = await buildCollegeRunReportSnapshot({
        runId: parsedRunId,
        collegeCodes: scope.collegeCodes,
      });
      if (snapshot.totalStudents === 0) {
        return fail("当前授权学院在该批次下暂无可导出数据。", 400);
      }

      docx = await buildRunAiReportDocx({
        runNo: run.runNo,
        taskName: run.task.taskName,
        taskStartDate: normalizeDateOnly(run.task.startDate),
        taskEndDate: normalizeDateOnly(run.task.endDate),
        generatedAt: formatDateTimeInAppTimezone(new Date()),
        status: "COLLEGE_SCOPED",
        totalCandidates: snapshot.candidateCount,
        successCount: snapshot.candidateCount,
        failureCount: 0,
        totalTokens: 0,
        reportText: buildCollegeRunReportText({
          runNo: run.runNo,
          taskName: run.task.taskName,
          taskStartDate: normalizeDateOnly(run.task.startDate),
          taskEndDate: normalizeDateOnly(run.task.endDate),
          collegeCodes: scope.collegeCodes,
          snapshot,
        }),
      });
    } else {
      docx = await buildRunAiReportDocx({
        runNo: run.runNo,
        taskName: run.task.taskName,
        taskStartDate: normalizeDateOnly(run.task.startDate),
        taskEndDate: normalizeDateOnly(run.task.endDate),
        generatedAt: formatDateTimeInAppTimezone(aiReport.finishedAt ?? aiReport.updatedAt),
        status: aiReport.status,
        totalCandidates: aiReport.totalCandidates,
        successCount: aiReport.successCount,
        failureCount: aiReport.failureCount,
        totalTokens: aiReport.totalTokens,
        reportText: aiReport.reportText,
      });
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "EXPORT",
      resourceType: "open_api_ai_report_docx",
      resourceId: parsedRunId.toString(),
      requestPayload: {
        authMode: viewer.authMode,
        tokenId: viewer.tokenId,
        scope: "download.read",
      },
      request,
    });

    return new Response(Buffer.from(docx), {
      status: 200,
      headers: {
        "content-type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "content-disposition": `attachment; filename=\"run-${run.runNo}-ai-report.docx\"`,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("runId")) {
      return fail(error.message, 400);
    }

    return fail(error instanceof Error ? error.message : "Failed to download run AI report.", 500);
  }
}
