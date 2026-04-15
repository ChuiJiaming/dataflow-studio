import { writeAuditLog } from "@/lib/audit";
import {
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { getApiViewerFromToken } from "@/lib/open-api-auth";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";
import { prisma } from "@/lib/prisma";

type RouteContext = {
  params: Promise<{ runId: string }>;
};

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

    const [run, candidateCount, scopedResultCount] = await prisma.$transaction([
      prisma.statTaskRun.findUnique({
        where: {
          id: parsedRunId,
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
          _count: {
            select: {
              results: true,
              summaries: true,
            },
          },
        },
      }),
      prisma.statTaskResult.count({
        where: {
          runId: parsedRunId,
          isCandidate: true,
          student: scope.isCollegeRestricted
            ? {
                collegeCode: {
                  in: scope.collegeCodes,
                },
              }
            : undefined,
        },
      }),
      prisma.statTaskResult.count({
        where: {
          runId: parsedRunId,
          student: scope.isCollegeRestricted
            ? {
                collegeCode: {
                  in: scope.collegeCodes,
                },
              }
            : undefined,
        },
      }),
    ]);

    if (!run) {
      return fail("Run not found.", 404);
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "open_api_run",
      resourceId: parsedRunId.toString(),
      requestPayload: {
        authMode: viewer.authMode,
        tokenId: viewer.tokenId,
        scope: "runs.read",
      },
      request,
    });

    return ok({
      ...run,
      _count: {
        ...run._count,
        results: scope.isCollegeRestricted ? scopedResultCount : run._count.results,
      },
      candidateCount,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("runId")) {
      return fail(error.message, 400);
    }

    return fail(error instanceof Error ? error.message : "Failed to get run.", 500);
  }
}
