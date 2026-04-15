import { Prisma, TaskRunStatus } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  isEmptyCollegeScope,
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { getApiViewerFromToken } from "@/lib/open-api-auth";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";
import { pagingSchema } from "@/lib/stat/validation";

const listRunsQuerySchema = pagingSchema.extend({
  taskId: z.coerce.bigint().positive().optional(),
  status: z.nativeEnum(TaskRunStatus).optional(),
});

function toTimestamp(value?: Date | null) {
  if (!value) {
    return null;
  }
  const ts = value.getTime();
  return Number.isFinite(ts) ? ts : null;
}

export async function GET(request: Request) {
  try {
    const auth = await getApiViewerFromToken(request, "runs.read");
    if (!auth.ok) {
      return fail(auth.message, auth.status);
    }
    const viewer = auth.viewer;
    const scope = resolveViewerAccessScope(viewer);

    const searchParams = new URL(request.url).searchParams;
    const query = listRunsQuerySchema.parse({
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
      taskId: searchParams.get("taskId") ?? undefined,
      status: searchParams.get("status") ?? undefined,
    });

    if (scope.isCollegeRestricted && isEmptyCollegeScope(scope)) {
      return ok({
        items: [],
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
        },
      });
    }

    const scopedRunAccess = await resolveScopedRunAccess({
      scope,
    });

    if (scope.isCollegeRestricted && !scopedRunAccess.visibleRunId) {
      return ok({
        items: [],
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
        },
      });
    }

    const where: Prisma.StatTaskRunWhereInput = scope.isCollegeRestricted
      ? {
          id: scopedRunAccess.visibleRunId ?? undefined,
          status: TaskRunStatus.SUCCESS,
          taskId: query.taskId,
        }
      : {
          taskId: query.taskId,
          status: query.status,
        };

    if (scope.isCollegeRestricted && query.status && query.status !== TaskRunStatus.SUCCESS) {
      return ok({
        items: [],
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
        },
      });
    }

    const [total, items] = await prisma.$transaction([
      prisma.statTaskRun.count({ where }),
      prisma.statTaskRun.findMany({
        where,
        include: {
          task: {
            select: {
              id: true,
              taskName: true,
              runMode: true,
              status: true,
              startDate: true,
              endDate: true,
            },
          },
          _count: {
            select: {
              results: true,
            },
          },
          aiReport: {
            select: {
              startedAt: true,
              status: true,
              finishedAt: true,
              reportText: true,
            },
          },
        },
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    const runIds = items.map((item) => item.id);
    const candidateCountRows =
      runIds.length === 0
        ? []
        : await prisma.statTaskResult.groupBy({
            by: ["runId"],
            where: {
          runId: {
            in: runIds,
          },
          isCandidate: true,
          student: scope.isCollegeRestricted
            ? {
                collegeCode: {
                  in: scope.collegeCodes,
                },
              }
            : undefined,
        },
            _count: {
              _all: true,
            },
          });
    const candidateCountMap = new Map(
      candidateCountRows.map((row) => [row.runId.toString(), row._count._all])
    );
    const scopedResultCountRows =
      scope.isCollegeRestricted && runIds.length > 0
        ? await prisma.statTaskResult.groupBy({
            by: ["runId"],
            where: {
              runId: {
                in: runIds,
              },
              student: {
                collegeCode: {
                  in: scope.collegeCodes,
                },
              },
            },
            _count: {
              _all: true,
            },
          })
        : [];
    const scopedResultCountMap = new Map(
      scopedResultCountRows.map((row) => [row.runId.toString(), row._count._all])
    );
    const triggeredByEmails = Array.from(
      new Set(
        items
          .map((item) => item.triggeredBy?.trim() ?? "")
          .filter((value) => value.includes("@"))
      )
    );
    const usersByEmail =
      triggeredByEmails.length === 0
        ? []
        : await prisma.user.findMany({
            where: {
              email: {
                in: triggeredByEmails,
              },
            },
            select: {
              email: true,
              name: true,
            },
          });
    const userNameByEmail = new Map(usersByEmail.map((user) => [user.email, user.name]));
    const itemsWithCandidateCount = items.map((item) => {
      const { aiReport, ...runBase } = item;
      const normalizedTriggeredBy = item.triggeredBy?.trim();
      const runFinishedAtTs = toTimestamp(item.finishedAt);
      const aiFinishedAtTs = toTimestamp(aiReport?.finishedAt);
      const runStartedAtTs = toTimestamp(item.startedAt);
      const aiStartedAtTs = toTimestamp(aiReport?.startedAt);
      const statDurationMs =
        runStartedAtTs !== null && runFinishedAtTs !== null
          ? Math.max(0, runFinishedAtTs - runStartedAtTs)
          : null;
      const aiDurationMs =
        aiStartedAtTs !== null && aiFinishedAtTs !== null
          ? Math.max(0, aiFinishedAtTs - aiStartedAtTs)
          : null;
      const lastCompletedAtTs =
        runFinishedAtTs === null && aiFinishedAtTs === null
          ? null
          : Math.max(runFinishedAtTs ?? Number.NEGATIVE_INFINITY, aiFinishedAtTs ?? Number.NEGATIVE_INFINITY);
      const lastCompletedAt = lastCompletedAtTs === null ? null : new Date(lastCompletedAtTs);
      const totalDurationMs =
        statDurationMs === null && aiDurationMs === null
          ? null
          : (statDurationMs ?? 0) + (aiDurationMs ?? 0);
      const aiStatus = aiReport?.status ?? "NOT_STARTED";
      const canViewReport = Boolean(
        aiReport &&
          (aiReport.status === "SUCCESS" || aiReport.status === "PARTIAL") &&
          aiReport.reportText?.trim()
      );

      return {
        ...runBase,
        _count: {
          ...runBase._count,
          results: scope.isCollegeRestricted
            ? scopedResultCountMap.get(item.id.toString()) ?? 0
            : runBase._count.results,
        },
        candidateCount: candidateCountMap.get(item.id.toString()) ?? 0,
        aiStatus,
        lastCompletedAt,
        totalDurationMs,
        canViewReport,
        triggeredByName: normalizedTriggeredBy
          ? userNameByEmail.get(normalizedTriggeredBy) ??
            (normalizedTriggeredBy.includes("@") ? null : normalizedTriggeredBy)
          : null,
      };
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "open_api_runs",
      requestPayload: {
        authMode: viewer.authMode,
        tokenId: viewer.tokenId,
        scope: "runs.read",
        query,
      },
      request,
    });

    return ok({
      items: itemsWithCandidateCount,
      paging: {
        page: query.page,
        pageSize: query.pageSize,
        total,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid runs query parameters.", 400, error.flatten());
    }

    return fail(error instanceof Error ? error.message : "Failed to list runs.", 500);
  }
}
