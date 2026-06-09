import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import { resetUserChatSession } from "@/lib/chat-storage";
import { fail, ok } from "@/lib/stat/http";

export async function POST(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }

    const nextSession = await resetUserChatSession(viewer.userId);

    await writeAuditLog({
      userId: viewer.userId,
      action: "DELETE",
      resourceType: "chat_session_reset",
      request,
    });

    return ok({
      reset: true,
      sessionId: nextSession.sessionId,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Failed to reset chat session.", 500);
  }
}
