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
import { OPEN_API_SCOPES } from "@/lib/open-api-auth";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";

const createSchema = z.object({
  name: z.string().trim().min(1).max(128),
  slug: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  scopes: z.array(z.enum(OPEN_API_SCOPES)).min(1).optional(),
});

function generateSlug(name: string) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);

  const suffix = randomBytes(3).toString("hex");
  return `${base || "chat"}-${suffix}`;
}

function createSecret() {
  const secret = `chatsec_${randomBytes(20).toString("base64url")}`;
  return {
    secret,
    secretHash: createHash("sha256").update(secret).digest("hex"),
  };
}

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }
    if (!isPublishedChatEnabled()) {
      return fail(PUBLISHED_CHAT_DISABLED_MESSAGE, 404);
    }

    const items = await prisma.chatPublish.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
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
      action: "QUERY",
      resourceType: "admin_chat_publishes",
      request,
    });

    return ok({
      items: items.map((item) => ({
        id: item.id.toString(),
        slug: item.slug,
        name: item.name,
        status: item.status,
        scopes: Array.isArray(item.scopes) ? item.scopes : [],
        createdBy: item.createdBy,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
    });
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : "Failed to list published chats.",
      500
    );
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
    if (!isPublishedChatEnabled()) {
      return fail(PUBLISHED_CHAT_DISABLED_MESSAGE, 404);
    }

    const payload = createSchema.parse(await request.json());
    const secret = createSecret();
    const created = await prisma.chatPublish.create({
      data: {
        slug: payload.slug || generateSlug(payload.name),
        name: payload.name,
        status: ChatPublishStatus.DISABLED,
        scopes: payload.scopes ?? ["runs.read", "data.read", "download.read", "chat"],
        secretHash: secret.secretHash,
        createdBy: viewer.userId,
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
      action: "CREATE",
      resourceType: "admin_chat_publish_create",
      resourceId: created.id.toString(),
      requestPayload: {
        slug: created.slug,
        scopes: created.scopes,
      },
      request,
    });

    return ok(
      {
        item: {
          id: created.id.toString(),
          slug: created.slug,
          name: created.name,
          status: created.status,
          scopes: Array.isArray(created.scopes) ? created.scopes : [],
          createdBy: created.createdBy,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        },
        secret: secret.secret,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid chat publish payload.", 400, error.flatten());
    }
    return fail(
      error instanceof Error ? error.message : "Failed to create published chat.",
      500
    );
  }
}
