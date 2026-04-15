import { ExportStatus, ExportType, RoleCode } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  isEmptyCollegeScope,
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { generateExportFile } from "@/lib/export";
import { getViewerFromRequest, hasAnyRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";
import { pagingSchema } from "@/lib/stat/validation";

const listExportsSchema = pagingSchema.extend({
  runId: z.coerce.bigint().positive().optional(),
  exportType: z.nativeEnum(ExportType).optional(),
  status: z.nativeEnum(ExportStatus).optional(),
});

const createExportSchema = z.object({
  runId: z.coerce.bigint().positive(),
  exportType: z.nativeEnum(ExportType),
});

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);

    const searchParams = new URL(request.url).searchParams;
    const query = listExportsSchema.parse({
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
      runId: searchParams.get("runId") ?? undefined,
      exportType: searchParams.get("exportType") ?? undefined,
      status: searchParams.get("status") ?? undefined,
    });

    const isAdmin = hasAnyRole(viewer, [RoleCode.ADMIN]);
    const scopedRunAccess = scope.isCollegeRestricted
      ? await resolveScopedRunAccess({
          scope,
        })
      : null;
    if (scope.isCollegeRestricted && !scopedRunAccess?.visibleRunId) {
      return ok({
        items: [],
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
        },
      });
    }
    if (
      scope.isCollegeRestricted &&
      query.runId &&
      scopedRunAccess?.visibleRunId &&
      query.runId !== scopedRunAccess.visibleRunId
    ) {
      return ok({
        items: [],
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
        },
      });
    }
    const where = {
      runId: scope.isCollegeRestricted
        ? scopedRunAccess?.visibleRunId ?? undefined
        : query.runId,
      exportType: query.exportType,
      status: query.status,
      requestedBy: isAdmin ? undefined : viewer.email,
    };

    const [total, items] = await prisma.$transaction([
      prisma.exportJob.count({ where }),
      prisma.exportJob.findMany({
        where,
        include: {
          run: {
            select: {
              id: true,
              runNo: true,
              task: {
                select: {
                  id: true,
                  taskName: true,
                },
              },
            },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "export_jobs",
      requestPayload: query,
      request,
    });

    return ok({
      items,
      paging: {
        page: query.page,
        pageSize: query.pageSize,
        total,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid export query parameters.", 400, error.flatten());
    }

    return fail(
      error instanceof Error ? error.message : "Failed to list export jobs.",
      500
    );
  }
}

export async function POST(request: Request) {
  const viewer = await getViewerFromRequest(request);
  if (!viewer) {
    return fail("Unauthorized.", 401);
  }
  const scope = resolveViewerAccessScope(viewer);
  if (scope.isCollegeRestricted && isEmptyCollegeScope(scope)) {
    return fail("当前账号未绑定学院范围。", 400);
  }

  try {
    const payload = createExportSchema.parse(await request.json());
    const scopedRunAccess = await resolveScopedRunAccess({
      scope,
      requestedRunId: payload.runId,
    });
    if (scope.isCollegeRestricted && scopedRunAccess.reason !== "OK") {
      return fail("Run not found.", 404);
    }

    const run = await prisma.statTaskRun.findUnique({
      where: {
        id: payload.runId,
      },
      select: {
        id: true,
      },
    });

    if (!run) {
      return fail("Run not found.", 404);
    }

    if (payload.exportType === ExportType.CANDIDATE_LIST) {
      const candidateCount = await prisma.statTaskResult.count({
        where: {
          runId: payload.runId,
          isCandidate: true,
          student: scope.isCollegeRestricted
            ? {
                collegeCode: {
                  in: scope.collegeCodes,
                },
              }
            : undefined,
        },
      });

      if (candidateCount === 0) {
        return fail("当前批次没有候选数据，无法导出候选名单。", 400);
      }
    }

    const initialJob = await prisma.exportJob.create({
      data: {
        runId: payload.runId,
        exportType: payload.exportType,
        status: ExportStatus.PROCESSING,
        requestedBy: viewer.email || viewer.name || viewer.userId,
      },
    });

    try {
      const generated = await generateExportFile({
        jobId: initialJob.id,
        runId: payload.runId,
        exportType: payload.exportType,
        collegeCodes: scope.isCollegeRestricted ? scope.collegeCodes : null,
        includeCounselor: !scope.isCollegeRestricted,
      });

      const finishedJob = await prisma.exportJob.update({
        where: {
          id: initialJob.id,
        },
        data: {
          status: ExportStatus.SUCCESS,
          filePath: generated.relativePath,
          finishedAt: new Date(),
        },
        include: {
          run: {
            select: {
              id: true,
              runNo: true,
              task: {
                select: {
                  id: true,
                  taskName: true,
                },
              },
            },
          },
        },
      });

      await writeAuditLog({
        userId: viewer.userId,
        action: "EXPORT",
        resourceType: "export_job",
        resourceId: finishedJob.id.toString(),
        requestPayload: {
          runId: payload.runId.toString(),
          exportType: payload.exportType,
          rowCount: generated.rowCount,
        },
        request,
      });

      return ok(finishedJob, { status: 201 });
    } catch (error) {
      await prisma.exportJob.update({
        where: {
          id: initialJob.id,
        },
        data: {
          status: ExportStatus.FAILED,
          finishedAt: new Date(),
        },
      });

      throw error;
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid export payload.", 400, error.flatten());
    }

    return fail(
      error instanceof Error ? error.message : "Failed to create export job.",
      500
    );
  }
}
