import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  canAdminRead,
  canAdminWrite,
  DEMO_READ_ONLY_MESSAGE,
  getViewerFromRequest,
} from "@/lib/authz";
import {
  readModelConfigRecord,
  readModelConfigPublicView,
  saveModelConfig,
} from "@/lib/llm-config-store";
import { decodeChatPromptConfig } from "@/lib/chat-prompt-config";
import { fail, ok } from "@/lib/stat/http";

const updatePromptConfigSchema = z.object({
  selectedModelId: z.string().trim().min(1).max(128).optional(),
  studentSummaryPrompt: z.string().trim().min(1).max(8_000).optional(),
  reportModelId: z.string().trim().min(1).max(128).optional(),
  runReportPrompt: z.string().trim().min(1).max(8_000).optional(),
  chatModelId: z.string().trim().min(1).max(128).optional(),
  chatPrompt: z.string().trim().min(1).max(8_000).optional(),
  chatEnabled: z.boolean().optional(),
});

async function buildPromptConfigPayload() {
  const publicView = await readModelConfigPublicView();
  const record = await readModelConfigRecord();
  const decoded = decodeChatPromptConfig(record?.chatPrompt);

  return {
    selectedModelId: publicView.selectedModelId,
    studentSummaryPrompt: publicView.studentSummaryPrompt,
    reportModelId: publicView.reportModelId,
    runReportPrompt: publicView.runReportPrompt,
    chatModelId: publicView.chatModelId,
    chatPrompt: decoded.prompt || publicView.chatPrompt,
    chatEnabled: publicView.chatEnabled,
    updatedAt: publicView.updatedAt,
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

    const payload = await buildPromptConfigPayload();

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_prompt_config",
      request,
    });

    return ok(payload);
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : "Failed to load prompt config.",
      500
    );
  }
}

export async function PUT(request: Request) {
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

    const payload = updatePromptConfigSchema.parse(await request.json());

    const savePayload: {
      selectedModelId?: string;
      studentSummaryPrompt?: string;
      reportModelId?: string;
      runReportPrompt?: string;
      chatModelId?: string;
      chatPrompt?: string;
      chatEnabled?: boolean;
    } = {};

    if (payload.selectedModelId) {
      savePayload.selectedModelId = payload.selectedModelId.trim();
    }
    if (payload.studentSummaryPrompt) {
      savePayload.studentSummaryPrompt = payload.studentSummaryPrompt.trim();
    }
    if (payload.reportModelId) {
      savePayload.reportModelId = payload.reportModelId.trim();
    }
    if (payload.runReportPrompt) {
      savePayload.runReportPrompt = payload.runReportPrompt.trim();
    }
    if (payload.chatModelId) {
      savePayload.chatModelId = payload.chatModelId.trim();
    }

    if (payload.chatPrompt) {
      savePayload.chatPrompt = payload.chatPrompt.trim();
    }

    if (payload.chatEnabled !== undefined) {
      savePayload.chatEnabled = payload.chatEnabled;
    }

    if (Object.keys(savePayload).length === 0) {
      return fail("未检测到可保存的配置项。", 400);
    }

    await saveModelConfig(savePayload);
    const savedPayload = await buildPromptConfigPayload();

    await writeAuditLog({
      userId: viewer.userId,
      action: "UPDATE",
      resourceType: "admin_prompt_config_update",
      requestPayload: {
        hasStudentModelUpdate: Boolean(payload.selectedModelId),
        hasStudentPromptUpdate: Boolean(payload.studentSummaryPrompt),
        hasReportModelUpdate: Boolean(payload.reportModelId),
        hasReportPromptUpdate: Boolean(payload.runReportPrompt),
        hasChatModelUpdate: Boolean(payload.chatModelId),
        hasChatPromptUpdate: Boolean(payload.chatPrompt),
        hasChatEnabledUpdate: payload.chatEnabled !== undefined,
      },
      request,
    });

    return ok(savedPayload);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid prompt config payload.", 400, error.flatten());
    }
    return fail(
      error instanceof Error ? error.message : "Failed to save prompt config.",
      500
    );
  }
}
