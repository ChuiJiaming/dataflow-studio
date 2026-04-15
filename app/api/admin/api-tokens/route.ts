import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  canAdminRead,
  canAdminWrite,
  DEMO_READ_ONLY_MESSAGE,
  getViewerFromRequest,
} from "@/lib/authz";
import { createPatToken, OPEN_API_SCOPES } from "@/lib/open-api-auth";
import { prisma } from "@/lib/prisma";
import { fail, ok, parseBooleanQuery } from "@/lib/stat/http";

const listApiTokensQuerySchema = z.object({
  userId: z.string().trim().min(1).max(64).optional(),
  includeRevoked: z.boolean().optional(),
});

const createApiTokenSchema = z.object({
  userId: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(64),
  scopes: z.array(z.enum(OPEN_API_SCOPES)).min(1).max(OPEN_API_SCOPES.length).optional(),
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
    const query = listApiTokensQuerySchema.parse({
      userId: searchParams.get("userId") ?? undefined,
      includeRevoked: parseBooleanQuery(searchParams.get("includeRevoked")),
    });
    const requestedUserId = query.userId?.trim() || null;
    const effectiveUserId = viewer.userId;

    const items = await prisma.apiAccessToken.findMany({
      where: {
        userId: effectiveUserId,
        revokedAt: query.includeRevoked === true ? undefined : null,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_api_tokens",
      requestPayload: {
        ...query,
        requestedUserId,
        effectiveUserId,
      },
      request,
    });

    return ok({
      items: items.map((item) => ({
        id: item.id.toString(),
        userId: item.userId,
        isOwner: item.userId === viewer.userId,
        userName: item.user.name,
        userEmail: item.user.email,
        createdBy: item.createdBy,
        label: item.label,
        tokenPrefix: item.tokenPrefix,
        scopes: Array.isArray(item.scopes) ? item.scopes : [],
        lastUsedAt: item.lastUsedAt,
        lastUsedIp: item.lastUsedIp,
        lastUsedUserAgent: item.lastUsedUserAgent,
        revokedAt: item.revokedAt,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid api tokens query parameters.", 400, error.flatten());
    }

    return fail(error instanceof Error ? error.message : "Failed to list API tokens.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }
    if (!canAdminWrite(viewer)) {
      return fail(DEMO_READ_ONLY_MESSAGE, 403);
    }

    const payload = createApiTokenSchema.parse(await request.json());
    const targetUserId = payload.userId.trim();
    if (targetUserId !== viewer.userId) {
      return fail("仅可为本人创建 Token。", 403);
    }

    const user = await prisma.user.findUnique({
      where: {
        id: targetUserId,
      },
      select: {
        id: true,
        name: true,
        email: true,
      },
    });
    if (!user) {
      return fail("User not found.", 404);
    }

    const { token, tokenHash, tokenPrefix } = createPatToken();
    const scopes = payload.scopes ?? [...OPEN_API_SCOPES];

    const created = await prisma.apiAccessToken.create({
      data: {
        userId: user.id,
        createdBy: viewer.userId,
        label: payload.label,
        tokenPrefix,
        tokenValue: token,
        tokenHash,
        scopes,
      },
      select: {
        id: true,
        userId: true,
        createdBy: true,
        label: true,
        tokenPrefix: true,
        scopes: true,
        lastUsedAt: true,
        lastUsedIp: true,
        lastUsedUserAgent: true,
        revokedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "CREATE",
      resourceType: "admin_api_token_create",
      resourceId: created.id.toString(),
      requestPayload: {
        tokenId: created.id.toString(),
        targetUserId: created.userId,
        label: created.label,
        scopes,
      },
      request,
    });

    return ok(
      {
        token,
        item: {
          id: created.id.toString(),
          userId: created.userId,
          createdBy: created.createdBy,
          label: created.label,
          tokenPrefix: created.tokenPrefix,
          scopes: Array.isArray(created.scopes) ? created.scopes : [],
          lastUsedAt: created.lastUsedAt,
          lastUsedIp: created.lastUsedIp,
          lastUsedUserAgent: created.lastUsedUserAgent,
          revokedAt: created.revokedAt,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid api token payload.", 400, error.flatten());
    }

    return fail(error instanceof Error ? error.message : "Failed to create API token.", 500);
  }
}
