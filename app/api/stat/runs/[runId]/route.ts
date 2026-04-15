import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import {
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";
import { prisma } from "@/lib/prisma";

type RouteContext = {
  params: Promise<{ runId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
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
      resourceType: "stat_run",
      resourceId: parsedRunId.toString(),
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

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);
    if (!scope.canWriteBusiness) {
      return fail("Forbidden.", 403);
    }

    const { runId } = await context.params;
    const parsedRunId = parseBigIntParam(runId, "runId");

    const deletedRun = await prisma.$transaction(async (tx) => {
      const run = await tx.statTaskRun.findUnique({
        where: { id: parsedRunId },
        select: {
          id: true,
          runNo: true,
          taskId: true,
        },
      });

      if (!run) {
        throw Object.assign(new Error("Run not found."), { code: "P2025" });
      }

      await tx.exportJob.deleteMany({
        where: {
          runId: parsedRunId,
        },
      });

      await tx.statTaskRun.delete({
        where: {
          id: parsedRunId,
        },
      });

      return run;
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "DELETE",
      resourceType: "stat_run_delete",
      resourceId: deletedRun.id.toString(),
      requestPayload: {
        runId: deletedRun.id.toString(),
        runNo: deletedRun.runNo,
        taskId: deletedRun.taskId.toString(),
      },
      request,
    });

    return ok({
      id: deletedRun.id.toString(),
      runNo: deletedRun.runNo,
      deleted: true,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("runId")) {
      return fail(error.message, 400);
    }

    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "P2025"
    ) {
      return fail("Run not found.", 404);
    }

    return fail(error instanceof Error ? error.message : "Failed to delete run.", 500);
  }
}
