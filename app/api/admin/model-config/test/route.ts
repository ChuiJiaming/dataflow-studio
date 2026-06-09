import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  canAdminRead,
  canAdminWrite,
  DEMO_READ_ONLY_MESSAGE,
  getViewerFromRequest,
} from "@/lib/authz";
import { resolveLlmConnection } from "@/lib/llm-config-store";
import { generateWithOpenAICompatibleGateway } from "@/lib/llm-generate";
import { maskApiBaseUrl } from "@/lib/llm";
import { fail, ok } from "@/lib/stat/http";

const testConnectionSchema = z.object({
  apiBaseUrl: z.string().trim().min(1).max(512).optional(),
  apiKey: z.string().trim().min(1).max(2_048).optional(),
  modelId: z.string().trim().min(1).max(128).optional(),
});

function buildTestErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";

  if (/^请先/.test(message) || /无法解密/.test(message)) {
    return message;
  }

  if (/401|403|unauthor/i.test(message)) {
    return "模型连接失败，请检查 API Key 权限。";
  }
  if (/404/i.test(message)) {
    return "模型连接失败，请检查 API 地址或模型 ID。";
  }
  if (/timeout|timed out|network|fetch/i.test(message)) {
    return "模型连接超时或网络不可达，请稍后重试。";
  }

  return "模型连接失败，请检查网关配置与模型可用性。";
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

    const payload = testConnectionSchema.parse(await request.json().catch(() => ({})));
    const connection = await resolveLlmConnection({
      temporaryApiBaseUrl: payload.apiBaseUrl,
      temporaryApiKey: payload.apiKey,
    });
    const modelId =
      payload.modelId?.trim() ||
      connection.selectedModelId ||
      connection.chatModelId ||
      connection.reportModelId;

    if (!modelId) {
      return fail("请先选择模型，或在测试时传入模型 ID。", 400);
    }

    const startedAt = Date.now();
    const result = await generateWithOpenAICompatibleGateway({
      apiBaseUrl: connection.apiBaseUrl,
      apiKey: connection.apiKey,
      modelId,
      prompt: "请只返回“连接成功”四个字。",
      temperature: 0,
      maxOutputTokens: 32,
    });
    const latencyMs = Date.now() - startedAt;

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_model_config_test",
      requestPayload: {
        usingTemporaryApiBaseUrl: connection.hasTemporaryApiBaseUrl,
        usingTemporaryApiKey: connection.hasTemporaryApiKey,
        apiBaseUrlMasked: maskApiBaseUrl(connection.apiBaseUrl),
        modelId,
        apiMode: result.apiMode,
        latencyMs,
      },
      request,
    });

    return ok({
      connected: true,
      modelId,
      latencyMs,
      preview: result.text.slice(0, 120),
      apiMode: result.apiMode,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid test payload.", 400, error.flatten());
    }
    return fail(buildTestErrorMessage(error), 500);
  }
}
