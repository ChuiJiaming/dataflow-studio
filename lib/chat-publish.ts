import { ChatPublishStatus } from "@prisma/client";

export const PUBLISHED_CHAT_DISABLED_MESSAGE = "Published chat is not enabled.";

export function isPublishedChatEnabled() {
  return process.env.ENABLE_PUBLISHED_CHAT === "true";
}

export const DEFAULT_CHAT_PUBLISH_STATUS = ChatPublishStatus.DISABLED;
