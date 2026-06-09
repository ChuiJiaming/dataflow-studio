import { writeAuditLog } from "@/lib/audit";
import { resolveScopedRunAccess, resolveViewerAccessScope } from "@/lib/access-scope";
import { generateCandidateListCsv } from "@/lib/export";
import { getApiViewerFromToken } from "@/lib/open-api-auth";
import { prisma } from "@/lib/prisma";
import { fail, parseBigIntParam } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ runId: string }>;
};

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

    const run = await prisma.statTaskRun.findUnique({
      where: {
        id: parsedRunId,
      },
      select: {
        id: true,
        runNo: true,
      },
    });

    if (!run) {
      return fail("Run not found.", 404);
    }

    const exported = await generateCandidateListCsv(parsedRunId, {
      collegeCodes: scope.isCollegeRestricted ? scope.collegeCodes : null,
      includeCounselor: !scope.isCollegeRestricted,
    });
    if (exported.rowCount === 0) {
      return fail("当前批次没有匹配学生数据，无法导出候选名单。", 400);
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "EXPORT",
      resourceType: "open_api_candidate_export",
      resourceId: parsedRunId.toString(),
      requestPayload: {
        authMode: viewer.authMode,
        tokenId: viewer.tokenId,
        scope: "download.read",
        runId: parsedRunId.toString(),
        rowCount: exported.rowCount,
      },
      request,
    });

    const fileName = `run-${run.runNo}-candidate-list.csv`;
    return new Response(exported.csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename=\"${fileName}\"`,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("runId")) {
      return fail(error.message, 400);
    }

    return fail(
      error instanceof Error ? error.message : "Failed to export candidate list.",
      500
    );
  }
}
