import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { canAdminRead, getViewerFromRequest } from "@/lib/authz";
import { resolveLlmConnection } from "@/lib/llm-config-store";
import { maskApiBaseUrl } from "@/lib/llm";
import { fail, ok } from "@/lib/stat/http";

const listModelsSchema = z.object({
  apiBaseUrl: z.string().trim().min(1).max(512).optional(),
  apiKey: z.string().trim().min(1).max(2_048).optional(),
});

type OpenAIModelItem = {
  id: string;
  created?: number;
  owned_by?: string;
};

function normalizeModelItems(input: unknown) {
  const rows = Array.isArray(input) ? input : [];
  const deduplicated = new Map<string, { id: string; createdAt?: number; ownedBy?: string }>();

  for (const row of rows) {
    if (typeof row !== "object" || !row) {
      continue;
    }

    const modelId = (row as OpenAIModelItem).id;
    if (typeof modelId !== "string" || !modelId.trim()) {
      continue;
    }

    if (deduplicated.has(modelId)) {
      continue;
    }

    const createdAtRaw = (row as OpenAIModelItem).created;
    const createdAt = Number.isFinite(createdAtRaw) ? Number(createdAtRaw) : undefined;
    const ownedByRaw = (row as OpenAIModelItem).owned_by;
    const ownedBy = typeof ownedByRaw === "string" && ownedByRaw.trim() ? ownedByRaw : undefined;

    deduplicated.set(modelId, {
      id: modelId,
      createdAt,
      ownedBy,
    });
  }

  return [...deduplicated.values()].sort((left, right) => left.id.localeCompare(right.id));
}

function buildModelsErrorMessage(status: number) {
  if (status === 401 || status === 403) {
    return "模型列表请求被拒绝，请检查 API Key 权限。";
  }
  if (status === 404) {
    return "模型列表接口不存在，请检查 API 地址是否为 OpenAI 兼容网关。";
  }
  if (status >= 500) {
    return "模型网关暂时不可用，请稍后重试。";
  }
  return `模型列表请求失败（HTTP ${status}）。`;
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

    const payload = listModelsSchema.parse(await request.json().catch(() => ({})));
    const connection = await resolveLlmConnection({
      temporaryApiBaseUrl: payload.apiBaseUrl,
      temporaryApiKey: payload.apiKey,
    });

    const response = await fetch(`${connection.apiBaseUrl}/models`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${connection.apiKey}`,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      return fail(buildModelsErrorMessage(response.status), response.status);
    }

    const body = (await response.json()) as { data?: unknown };
    const items = normalizeModelItems(body.data);

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_model_config_models",
      requestPayload: {
        usingTemporaryApiBaseUrl: connection.hasTemporaryApiBaseUrl,
        usingTemporaryApiKey: connection.hasTemporaryApiKey,
        apiBaseUrlMasked: maskApiBaseUrl(connection.apiBaseUrl),
        modelCount: items.length,
      },
      request,
    });

    return ok({
      items,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid model list payload.", 400, error.flatten());
    }
    return fail(
      error instanceof Error ? error.message : "Failed to load model list.",
      500
    );
  }
}
