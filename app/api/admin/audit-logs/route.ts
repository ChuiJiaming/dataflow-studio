import { AuditAction } from "@prisma/client";
import { z } from "zod";

import { canAdminRead, getViewerFromRequest } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";
import { pagingSchema } from "@/lib/stat/validation";

const auditLogQuerySchema = pagingSchema.extend({
  action: z.nativeEnum(AuditAction).optional(),
  userId: z.string().trim().min(1).max(64).optional(),
  resourceType: z.string().trim().min(1).max(64).optional(),
  keyword: z.string().trim().min(1).max(128).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
});

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }

    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }

    const searchParams = new URL(request.url).searchParams;
    const query = auditLogQuerySchema.parse({
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
      action: searchParams.get("action") ?? undefined,
      userId: searchParams.get("userId") ?? undefined,
      resourceType: searchParams.get("resourceType") ?? undefined,
      keyword: searchParams.get("keyword") ?? undefined,
      dateFrom: searchParams.get("dateFrom") ?? undefined,
      dateTo: searchParams.get("dateTo") ?? undefined,
    });

    const where = {
      action: query.action,
      userId: query.userId,
      resourceType: query.resourceType,
      createdAt:
        query.dateFrom || query.dateTo
          ? {
              gte: query.dateFrom,
              lte: query.dateTo,
            }
          : undefined,
      OR: query.keyword
        ? [
            {
              userId: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              resourceType: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              resourceId: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              userAgent: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
          ]
        : undefined,
    };

    const [total, items] = await prisma.$transaction([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: {
          createdAt: "desc",
        },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    const userIds = [...new Set(items.map(item => item.userId).filter(Boolean) as string[])];
    const users = userIds.length
      ? await prisma.user.findMany({
          where: {
            id: {
              in: userIds,
            },
          },
          select: {
            id: true,
            name: true,
          },
        })
      : [];
    const userNameById = new Map(users.map(user => [user.id, user.name]));

    return ok({
      items: items.map(item => ({
        ...item,
        userName: item.userId ? (userNameById.get(item.userId) ?? null) : null,
      })),
      paging: {
        page: query.page,
        pageSize: query.pageSize,
        total,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid audit query parameters.", 400, error.flatten());
    }

    return fail(
      error instanceof Error ? error.message : "Failed to list audit logs.",
      500
    );
  }
}
