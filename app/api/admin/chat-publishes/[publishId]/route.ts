import { randomBytes, createHash } from "node:crypto";
import { ChatPublishStatus } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  canAdminRead,
  canAdminWrite,
  DEMO_READ_ONLY_MESSAGE,
  getViewerFromRequest,
} from "@/lib/authz";
import { PUBLISHED_CHAT_DISABLED_MESSAGE, isPublishedChatEnabled } from "@/lib/chat-publish";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ publishId: string }>;
};

const patchSchema = z.object({
  action: z.enum(["enable", "disable", "rotate-secret"]),
});

function createSecret() {
  const secret = `chatsec_${randomBytes(20).toString("base64url")}`;
  return {
    secret,
    secretHash: createHash("sha256").update(secret).digest("hex"),
  };
}

function parsePublishId(rawValue: string) {
  try {
    return BigInt(rawValue);
  } catch {
    throw new Error("publishId must be a valid integer");
  }
}

export async function PATCH(request: Request, context: RouteContext) {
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
    if (!isPublishedChatEnabled()) {
      return fail(PUBLISHED_CHAT_DISABLED_MESSAGE, 404);
    }

    const { publishId } = await context.params;
    const parsedPublishId = parsePublishId(publishId);
    const payload = patchSchema.parse(await request.json());

    const rotateSecret = payload.action === "rotate-secret" ? createSecret() : null;
    const statusUpdate =
      payload.action === "enable"
        ? ChatPublishStatus.ACTIVE
        : payload.action === "disable"
          ? ChatPublishStatus.DISABLED
          : undefined;

    const updated = await prisma.chatPublish.update({
      where: {
        id: parsedPublishId,
      },
      data: {
        status: statusUpdate,
        secretHash: rotateSecret?.secretHash,
      },
      select: {
        id: true,
        slug: true,
        name: true,
        status: true,
        scopes: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "UPDATE",
      resourceType: "admin_chat_publish_update",
      resourceId: updated.id.toString(),
      requestPayload: {
        action: payload.action,
      },
      request,
    });

    return ok({
      item: {
        id: updated.id.toString(),
        slug: updated.slug,
        name: updated.name,
        status: updated.status,
        scopes: Array.isArray(updated.scopes) ? updated.scopes : [],
        createdBy: updated.createdBy,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      },
      secret: rotateSecret?.secret ?? null,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid chat publish update payload.", 400, error.flatten());
    }
    if (error instanceof Error && error.message.includes("publishId")) {
      return fail(error.message, 400);
    }
    return fail(
      error instanceof Error ? error.message : "Failed to update published chat.",
      500
    );
  }
}
