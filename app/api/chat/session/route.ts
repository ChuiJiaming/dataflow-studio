import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import { listUserChatHistory } from "@/lib/chat-storage";
import { readModelConfigPublicView } from "@/lib/llm-config-store";
import { fail, ok } from "@/lib/stat/http";

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }

    const payload = await listUserChatHistory(viewer.userId);
    const modelConfig = await readModelConfigPublicView();
    const chatEnabled = modelConfig.chatEnabled !== false;

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "chat_session_query",
      requestPayload: {
        messageCount: payload.messages.length,
        chatEnabled,
      },
      request,
    });

    return ok({
      ...payload,
      chatEnabled,
      suggestedQuestions: [],
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Failed to load chat session.", 500);
  }
}
