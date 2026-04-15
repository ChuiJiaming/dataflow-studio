import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  canAdminRead,
  canAdminWrite,
  DEMO_READ_ONLY_MESSAGE,
  getViewerFromRequest,
} from "@/lib/authz";
import { readModelConfigPublicView, saveModelConfig } from "@/lib/llm-config-store";
import { fail, ok } from "@/lib/stat/http";

const updateModelConfigSchema = z.object({
  selectedModelId: z.string().trim().min(1).max(128).optional(),
  apiBaseUrl: z.string().trim().min(1).max(512).optional(),
  apiKey: z.string().trim().min(1).max(2_048).optional(),
});

function toModelConnectionPayload(input: Awaited<ReturnType<typeof readModelConfigPublicView>>) {
  return {
    hasApiBaseUrl: input.hasApiBaseUrl,
    apiBaseUrlMasked: input.apiBaseUrlMasked,
    hasApiKey: input.hasApiKey,
    apiKeyMasked: input.apiKeyMasked,
    selectedModelId: input.selectedModelId,
    updatedAt: input.updatedAt,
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

    const config = await readModelConfigPublicView();

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_model_config",
      request,
    });

    return ok(toModelConnectionPayload(config));
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : "Failed to load model config.",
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

    const payload = updateModelConfigSchema.parse(await request.json());
    const saved = await saveModelConfig(payload);

    await writeAuditLog({
      userId: viewer.userId,
      action: "UPDATE",
      resourceType: "admin_model_config_update",
      requestPayload: {
        hasApiBaseUrlUpdate: Boolean(payload.apiBaseUrl),
        hasApiKeyUpdate: Boolean(payload.apiKey),
        hasModelIdUpdate: Boolean(payload.selectedModelId),
      },
      request,
    });

    return ok(toModelConnectionPayload(saved));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid model config payload.", 400, error.flatten());
    }
    return fail(
      error instanceof Error ? error.message : "Failed to save model config.",
      500
    );
  }
}
