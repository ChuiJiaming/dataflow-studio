import { ChatMessageRole, Prisma } from "@prisma/client";
import type { UIMessage } from "ai";

import { prisma } from "@/lib/prisma";

const MAX_HISTORY_MESSAGES = 120;

type ChatPart = UIMessage["parts"][number];

type StoredChatMessage = Prisma.ChatMessageGetPayload<{
  select: {
    id: true;
    uiMessageId: true;
    role: true;
    content: true;
    parts: true;
    createdAt: true;
  };
}>;

function normalizeUiParts(parts: unknown): ChatPart[] {
  if (!Array.isArray(parts)) {
    return [];
  }

  return parts.filter((part) => typeof part === "object" && part !== null) as ChatPart[];
}

function extractText(parts: ChatPart[]) {
  return parts
    .filter(
      (part): part is ChatPart & { type: "text"; text: string } =>
        part.type === "text" && typeof (part as { text?: unknown }).text === "string"
    )
    .map((part) => part.text.trim())
    .filter(Boolean)
    .join("\n");
}

function toUiMessage(message: StoredChatMessage): UIMessage {
  const parts = normalizeUiParts(message.parts);
  const normalizedParts =
    parts.length > 0
      ? parts
      : message.content
        ? ([{ type: "text", text: message.content }] as ChatPart[])
        : [];

  return {
    id: message.uiMessageId || `chat-${message.id.toString()}`,
    role: message.role === ChatMessageRole.USER ? "user" : "assistant",
    parts: normalizedParts,
  };
}

async function createSession(userId: string) {
  return prisma.chatSession.create({
    data: {
      userId,
    },
    select: {
      id: true,
      updatedAt: true,
    },
  });
}

async function findActiveSession(userId: string) {
  return prisma.chatSession.findFirst({
    where: {
      userId,
      archivedAt: null,
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      updatedAt: true,
    },
  });
}

function parseExpectedSessionId(value?: string | null) {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
}

async function resolveWritableSession(input: {
  userId: string;
  expectedSessionId?: string | null;
}) {
  const expectedSessionId = parseExpectedSessionId(input.expectedSessionId);
  const existing = await findActiveSession(input.userId);

  if (existing && expectedSessionId !== null && existing.id !== expectedSessionId) {
    return null;
  }

  if (existing) {
    return existing;
  }

  const created = await createSession(input.userId);
  if (expectedSessionId !== null && created.id !== expectedSessionId) {
    return null;
  }

  return created;
}

export async function listUserChatHistory(userId: string) {
  const session = await prisma.chatSession.findFirst({
    where: {
      userId,
      archivedAt: null,
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      updatedAt: true,
      messages: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: MAX_HISTORY_MESSAGES,
        select: {
          id: true,
          uiMessageId: true,
          role: true,
          content: true,
          parts: true,
          createdAt: true,
        },
      },
    },
  });

  if (!session) {
    return {
      sessionId: null,
      updatedAt: null,
      messages: [] as UIMessage[],
    };
  }

  return {
    sessionId: session.id.toString(),
    updatedAt: session.updatedAt,
    messages: session.messages.map(toUiMessage),
  };
}

export async function appendUserChatMessage(input: {
  userId: string;
  uiMessageId: string;
  text: string;
  parts: unknown[];
  expectedSessionId?: string | null;
}) {
  const session = await resolveWritableSession({
    userId: input.userId,
    expectedSessionId: input.expectedSessionId,
  });
  if (!session) {
    return null;
  }
  const content = input.text.trim();
  const parts = normalizeUiParts(input.parts);

  if (!content && parts.length === 0) {
    return session.id;
  }

  await prisma.chatMessage.upsert({
    where: {
      sessionId_uiMessageId: {
        sessionId: session.id,
        uiMessageId: input.uiMessageId,
      },
    },
    create: {
      sessionId: session.id,
      uiMessageId: input.uiMessageId,
      role: ChatMessageRole.USER,
      content: content || null,
      parts: parts as Prisma.InputJsonValue,
    },
    update: {
      content: content || null,
      parts: parts as Prisma.InputJsonValue,
    },
  });

  return session.id;
}

export async function appendAssistantChatMessage(input: {
  userId: string;
  message: UIMessage;
  expectedSessionId?: string | null;
}) {
  const session = await resolveWritableSession({
    userId: input.userId,
    expectedSessionId: input.expectedSessionId,
  });
  if (!session) {
    return;
  }
  const parts = normalizeUiParts(input.message.parts);
  const content = extractText(parts);
  const uiMessageId = input.message.id || `assistant-${Date.now()}`;

  await prisma.chatMessage.upsert({
    where: {
      sessionId_uiMessageId: {
        sessionId: session.id,
        uiMessageId,
      },
    },
    create: {
      sessionId: session.id,
      uiMessageId,
      role: ChatMessageRole.ASSISTANT,
      content: content || null,
      parts: parts as Prisma.InputJsonValue,
    },
    update: {
      content: content || null,
      parts: parts as Prisma.InputJsonValue,
    },
  });
}

export async function resetUserChatSession(userId: string) {
  const now = new Date();
  const session = await prisma.$transaction(async (tx) => {
    await tx.chatSession.updateMany({
      where: {
        userId,
        archivedAt: null,
      },
      data: {
        archivedAt: now,
      },
    });

    return tx.chatSession.create({
      data: {
        userId,
      },
      select: {
        id: true,
        updatedAt: true,
      },
    });
  });

  return {
    sessionId: session.id.toString(),
    updatedAt: session.updatedAt,
  };
}
