import { writeAuditLog } from "@/lib/audit";
import {
  canAdminRead,
  canAdminWrite,
  DEMO_READ_ONLY_MESSAGE,
  getViewerFromRequest,
} from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ tokenId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }

    const { tokenId } = await context.params;
    const parsedTokenId = parseBigIntParam(tokenId, "tokenId");

    const item = await prisma.apiAccessToken.findUnique({
      where: {
        id: parsedTokenId,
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
    });

    if (!item) {
      return fail("API token not found.", 404);
    }

    if (item.userId !== viewer.userId) {
      return fail("仅可读取本人 Token 明文。", 403);
    }

    if (!item.tokenValue) {
      return fail("当前 Token 尚不支持回读，请重新创建后再复制。", 400);
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_api_token_read",
      resourceId: parsedTokenId.toString(),
      requestPayload: {
        tokenId: parsedTokenId.toString(),
      },
      request,
    });

    return ok({
      id: item.id.toString(),
      userId: item.userId,
      userName: item.user.name,
      userEmail: item.user.email,
      label: item.label,
      tokenPrefix: item.tokenPrefix,
      token: item.tokenValue,
      scopes: Array.isArray(item.scopes) ? item.scopes : [],
      revokedAt: item.revokedAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("tokenId")) {
      return fail(error.message, 400);
    }

    return fail(error instanceof Error ? error.message : "Failed to get API token.", 500);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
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

    const { tokenId } = await context.params;
    const parsedTokenId = parseBigIntParam(tokenId, "tokenId");

    const existing = await prisma.apiAccessToken.findUnique({
      where: {
        id: parsedTokenId,
      },
      select: {
        id: true,
        userId: true,
        revokedAt: true,
      },
    });

    if (!existing) {
      return fail("API token not found.", 404);
    }

    if (existing.userId !== viewer.userId) {
      return fail("仅可吊销本人 Token。", 403);
    }

    if (!existing.revokedAt) {
      await prisma.apiAccessToken.update({
        where: {
          id: parsedTokenId,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "DELETE",
      resourceType: "admin_api_token_revoke",
      resourceId: parsedTokenId.toString(),
      requestPayload: {
        tokenId: parsedTokenId.toString(),
      },
      request,
    });

    return ok({
      tokenId: parsedTokenId.toString(),
      revoked: true,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("tokenId")) {
      return fail(error.message, 400);
    }

    return fail(error instanceof Error ? error.message : "Failed to revoke API token.", 500);
  }
}
