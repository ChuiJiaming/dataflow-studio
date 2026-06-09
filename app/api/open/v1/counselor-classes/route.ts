import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { resolveViewerAccessScope } from "@/lib/access-scope";
import { getApiViewerFromToken } from "@/lib/open-api-auth";
import { prisma } from "@/lib/prisma";
import { fail, ok, parseBooleanQuery } from "@/lib/stat/http";
import { pagingSchema } from "@/lib/stat/validation";

const listCounselorClassesQuerySchema = pagingSchema.extend({
  keyword: z.string().trim().min(1).max(64).optional(),
  grade: z.string().trim().min(1).max(16).optional(),
  className: z.string().trim().min(1).max(64).optional(),
  isActive: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    const auth = await getApiViewerFromToken(request, "data.read");
    if (!auth.ok) {
      return fail(auth.message, auth.status);
    }
    const viewer = auth.viewer;
    const scope = resolveViewerAccessScope(viewer);
    if (!scope.canAccessCounselor) {
      return fail("Forbidden.", 403);
    }

    const searchParams = new URL(request.url).searchParams;
    const query = listCounselorClassesQuerySchema.parse({
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
      keyword: searchParams.get("keyword") ?? undefined,
      grade: searchParams.get("grade") ?? undefined,
      className: searchParams.get("className") ?? undefined,
      isActive: parseBooleanQuery(searchParams.get("isActive")),
    });

    const isActiveCode =
      query.isActive === undefined ? undefined : query.isActive ? "1" : "0";

    const where = {
      grade: query.grade,
      className: query.className,
      isActive: isActiveCode,
      OR: query.keyword
        ? [
            {
              counselorNo: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              counselorName: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              grade: {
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
          ]
        : undefined,
    };

    const [total, totalAll, rawItems] = await prisma.$transaction([
      prisma.counselorClass.count({ where }),
      prisma.counselorClass.count(),
      prisma.counselorClass.findMany({
        where,
        select: {
          id: true,
          counselorNo: true,
          counselorName: true,
          grade: true,
          className: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    const items = rawItems.map((item) => ({
      ...item,
      isActive:
        item.isActive === "1" ||
        item.isActive?.toLowerCase() === "true",
    }));

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "open_api_counselor_classes",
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
      summary: {
        totalAll,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail(
        "Invalid counselor classes query parameters.",
        400,
        error.flatten()
      );
    }

    return fail(
      error instanceof Error
        ? error.message
        : "Failed to list counselor classes.",
      500
    );
  }
}
