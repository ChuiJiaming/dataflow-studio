import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  isEmptyCollegeScope,
  resolveScopedCollegeCodes,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { getApiViewerFromToken } from "@/lib/open-api-auth";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";
import { pagingSchema } from "@/lib/stat/validation";

const listStudentsQuerySchema = pagingSchema.extend({
  keyword: z.string().trim().min(1).max(64).optional(),
  grade: z.string().trim().min(1).max(16).optional(),
  collegeCode: z.string().trim().min(1).max(32).optional(),
});

export async function GET(request: Request) {
  try {
    const auth = await getApiViewerFromToken(request, "data.read");
    if (!auth.ok) {
      return fail(auth.message, auth.status);
    }
    const viewer = auth.viewer;
    const scope = resolveViewerAccessScope(viewer);

    const searchParams = new URL(request.url).searchParams;
    const query = listStudentsQuerySchema.parse({
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
      keyword: searchParams.get("keyword") ?? undefined,
      grade: searchParams.get("grade") ?? undefined,
      collegeCode: searchParams.get("collegeCode") ?? undefined,
    });

    if (scope.isCollegeRestricted && isEmptyCollegeScope(scope)) {
      return ok({
        items: [],
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
        },
        facets: {
          gradeOptions: [],
        },
      });
    }

    const scopedCollegeCodes = resolveScopedCollegeCodes({
      scope,
      requestedCollegeCode: query.collegeCode,
    });
    if (scope.isCollegeRestricted && scopedCollegeCodes && scopedCollegeCodes.length === 0) {
      return ok({
        items: [],
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
        },
        facets: {
          gradeOptions: [],
        },
      });
    }

    const where = {
      grade: query.grade,
      collegeCode: scope.isCollegeRestricted
        ? {
            in: scopedCollegeCodes ?? scope.collegeCodes,
          }
        : query.collegeCode
          ? {
              contains: query.collegeCode,
              mode: "insensitive" as const,
            }
          : undefined,
      OR: query.keyword
        ? [
            {
              studentNo: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              name: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              collegeName: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              majorName: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              className: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              collegeCode: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
          ]
        : undefined,
    };

    const [total, items, gradeOptions] = await prisma.$transaction([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
        select: {
          studentNo: true,
          name: true,
          collegeCode: true,
          collegeName: true,
          majorName: true,
          grade: true,
          className: true,
        },
        orderBy: [{ updatedAt: "desc" }, { studentNo: "asc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.student.findMany({
        distinct: ["grade"],
        where: {
          collegeCode: scope.isCollegeRestricted
            ? {
                in: scopedCollegeCodes ?? scope.collegeCodes,
              }
            : undefined,
        },
        select: {
          grade: true,
        },
        orderBy: {
          grade: "desc",
        },
      }),
    ]);

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "open_api_students",
      requestPayload: {
        authMode: viewer.authMode,
        tokenId: viewer.tokenId,
        scope: "data.read",
        query,
      },
      request,
    });

    return ok({
      items,
      paging: {
        page: query.page,
        pageSize: query.pageSize,
        total,
      },
      facets: {
        gradeOptions: gradeOptions.map((item) => item.grade),
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid students query parameters.", 400, error.flatten());
    }

    return fail(
      error instanceof Error ? error.message : "Failed to list students.",
      500
    );
  }
}
