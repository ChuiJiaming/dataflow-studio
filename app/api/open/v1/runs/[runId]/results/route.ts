import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  isEmptyCollegeScope,
  resolveScopedCollegeCodeExact,
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { getApiViewerFromToken } from "@/lib/open-api-auth";
import { prisma } from "@/lib/prisma";
import { fail, ok, parseBigIntParam, parseBooleanQuery } from "@/lib/stat/http";
import { pagingSchema } from "@/lib/stat/validation";

const resultQuerySchema = pagingSchema.extend({
  isCandidate: z.boolean().optional(),
  collegeCode: z.string().trim().min(1).optional(),
  grade: z.string().trim().min(1).optional(),
});

function isCounselorClassActive(value?: string | null) {
  const normalized = value?.trim().toLowerCase();
  return normalized === "1" || normalized === "true";
}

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

    const searchParams = new URL(request.url).searchParams;
    const parsedIsCandidate = parseBooleanQuery(searchParams.get("isCandidate"));
    const query = resultQuerySchema.parse({
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
      isCandidate: parsedIsCandidate ?? true,
      collegeCode: searchParams.get("collegeCode") ?? undefined,
      grade: searchParams.get("grade") ?? undefined,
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

    const scopedExactCollegeCode = resolveScopedCollegeCodeExact({
      scope,
      requestedCollegeCode: query.collegeCode,
    });
    if (scopedExactCollegeCode === "__NO_VISIBLE_COLLEGE__") {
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
      runId: parsedRunId,
      isCandidate: query.isCandidate,
      student: {
        collegeCode: scope.isCollegeRestricted
          ? {
              in: scope.collegeCodes,
            }
          : scopedExactCollegeCode ?? undefined,
        grade: query.grade,
      },
    };

    const [total, items] = await prisma.$transaction([
      prisma.statTaskResult.count({ where }),
      prisma.statTaskResult.findMany({
        where,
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
        orderBy: [{ isCandidate: "desc" }, { avgDailyAmount: "asc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    const counselorNameByClass = new Map<string, { counselorName: string; isActive: boolean }>();
    if (!scope.isCollegeRestricted) {
      const counselorKeys = Array.from(
        new Set(items.map((item) => `${item.student.grade}::${item.student.className}`))
      );
      const counselorFilters = counselorKeys
        .map((key) => {
          const [grade, className] = key.split("::");
          if (!grade || !className) {
            return null;
          }
          return { grade, className };
        })
        .filter((item): item is { grade: string; className: string } => Boolean(item));
      const counselorRows =
        counselorFilters.length === 0
          ? []
          : await prisma.counselorClass.findMany({
              where: {
                OR: counselorFilters,
              },
              select: {
                grade: true,
                className: true,
                counselorName: true,
                isActive: true,
                updatedAt: true,
              },
              orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
            });
      for (const row of counselorRows) {
        const key = `${row.grade}::${row.className}`;
        const active = isCounselorClassActive(row.isActive);
        const existing = counselorNameByClass.get(key);
        if (!existing) {
          counselorNameByClass.set(key, {
            counselorName: row.counselorName,
            isActive: active,
          });
          continue;
        }
        if (!existing.isActive && active) {
          counselorNameByClass.set(key, {
            counselorName: row.counselorName,
            isActive: true,
          });
        }
      }
    }

    const itemsWithCounselor = items.map((item) => {
      const key = `${item.student.grade}::${item.student.className}`;
      return {
        ...item,
        counselorName: scope.isCollegeRestricted
          ? null
          : counselorNameByClass.get(key)?.counselorName ?? null,
      };
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "open_api_run_results",
      resourceId: parsedRunId.toString(),
      requestPayload: {
        authMode: viewer.authMode,
        tokenId: viewer.tokenId,
        scope: "runs.read",
        query,
      },
      request,
    });

    return ok({
      items: itemsWithCounselor,
      paging: {
        page: query.page,
        pageSize: query.pageSize,
        total,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid results query parameters.", 400, error.flatten());
    }

    if (error instanceof Error && error.message.includes("runId")) {
      return fail(error.message, 400);
    }

    return fail(
      error instanceof Error ? error.message : "Failed to list run results.",
      500
    );
  }
}
