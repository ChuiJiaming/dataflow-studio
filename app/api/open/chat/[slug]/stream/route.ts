import { PUBLISHED_CHAT_DISABLED_MESSAGE, isPublishedChatEnabled } from "@/lib/chat-publish";
import { fail } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ slug: string }>;
};

export async function POST(_request: Request, context: RouteContext) {
  const { slug } = await context.params;

  if (!slug.trim()) {
    return fail("slug is required.", 400);
  }

  if (!isPublishedChatEnabled()) {
    return fail(PUBLISHED_CHAT_DISABLED_MESSAGE, 404);
  }

  return fail("Published chat stream is reserved for phase 2.", 501);
}
