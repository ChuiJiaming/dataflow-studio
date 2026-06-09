import { Prisma } from "@prisma/client";

import {
  LLM_MODEL_CONFIG_SINGLETON_KEY,
  decryptSecret,
  encryptSecret,
  maskApiBaseUrl,
  maskApiKey,
  normalizeOpenAICompatibleBaseUrl,
} from "@/lib/llm";
import { decodeChatPromptConfig } from "@/lib/chat-prompt-config";
import { prisma } from "@/lib/prisma";

type ModelConfigRecord = Prisma.LlmModelConfigGetPayload<{
  select: {
    id: true;
    apiBaseUrl: true;
    apiKeyEncrypted: true;
    selectedModelId: true;
    studentSummaryPrompt: true;
    reportModelId: true;
    runReportPrompt: true;
    chatModelId: true;
    chatPrompt: true;
    chatEnabled: true;
    updatedAt: true;
  };
}>;

type ModelConfigDelegate = {
  findUnique: (args: unknown) => Promise<ModelConfigRecord | null>;
  upsert: (args: unknown) => Promise<unknown>;
};

export type ModelConfigPublicView = {
  hasApiBaseUrl: boolean;
  apiBaseUrlMasked: string | null;
  hasApiKey: boolean;
  apiKeyMasked: string | null;
  selectedModelId: string | null;
  studentSummaryPrompt: string;
  reportModelId: string | null;
  runReportPrompt: string;
  chatModelId: string | null;
  chatPrompt: string;
  chatEnabled: boolean;
  updatedAt: Date | null;
};

export type ResolvedLlmConnection = {
  apiBaseUrl: string;
  apiKey: string;
  selectedModelId: string | null;
  studentSummaryPrompt: string;
  reportModelId: string | null;
  runReportPrompt: string;
  chatModelId: string | null;
  chatPrompt: string;
  chatEnabled: boolean;
  hasTemporaryApiBaseUrl: boolean;
  hasTemporaryApiKey: boolean;
};

export type SaveModelConfigInput = {
  selectedModelId?: string;
  studentSummaryPrompt?: string;
  reportModelId?: string;
  runReportPrompt?: string;
  chatModelId?: string;
  chatPrompt?: string;
  chatEnabled?: boolean;
  apiBaseUrl?: string;
  apiKey?: string;
};

const DEFAULT_MODEL_CONFIG_PUBLIC_VIEW: ModelConfigPublicView = {
  hasApiBaseUrl: false,
  apiBaseUrlMasked: null,
  hasApiKey: false,
  apiKeyMasked: null,
  selectedModelId: null,
  studentSummaryPrompt: "",
  reportModelId: null,
  runReportPrompt: "",
  chatModelId: null,
  chatPrompt: "",
  chatEnabled: true,
  updatedAt: null,
};

function trimToNullable(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function toPublicView(record: ModelConfigRecord | null): ModelConfigPublicView {
  const normalizedBaseUrl = trimToNullable(record?.apiBaseUrl);
  const decodedChatPrompt = decodeChatPromptConfig(record?.chatPrompt);
  const decryptedKey = (() => {
    try {
      return trimToNullable(decryptSecret(record?.apiKeyEncrypted));
    } catch {
      return null;
    }
  })();

  return {
    hasApiBaseUrl: Boolean(normalizedBaseUrl),
    apiBaseUrlMasked: normalizedBaseUrl ? maskApiBaseUrl(normalizedBaseUrl) : null,
    hasApiKey: Boolean(decryptedKey),
    apiKeyMasked: decryptedKey ? maskApiKey(decryptedKey) : null,
    selectedModelId: trimToNullable(record?.selectedModelId),
    studentSummaryPrompt: trimToNullable(record?.studentSummaryPrompt) ?? "",
    reportModelId: trimToNullable(record?.reportModelId),
    runReportPrompt: trimToNullable(record?.runReportPrompt) ?? "",
    chatModelId: trimToNullable(record?.chatModelId),
    chatPrompt: decodedChatPrompt.prompt,
    chatEnabled: record?.chatEnabled ?? true,
    updatedAt: record?.updatedAt ?? null,
  };
}

function isModelConfigStorageUnavailableError(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2021" || error.code === "P2022";
  }

  if (error instanceof Error) {
    return (
      error.message.includes("llmModelConfig") ||
      error.message.includes("llm_model_configs")
    );
  }

  return false;
}

export async function readModelConfigRecord() {
  const modelConfigDelegate = (prisma as unknown as {
    llmModelConfig?: ModelConfigDelegate;
  }).llmModelConfig;

  if (!modelConfigDelegate || typeof modelConfigDelegate.findUnique !== "function") {
    return null;
  }

  try {
    return await modelConfigDelegate.findUnique({
      where: {
        singletonKey: LLM_MODEL_CONFIG_SINGLETON_KEY,
      },
      select: {
        id: true,
        apiBaseUrl: true,
        apiKeyEncrypted: true,
        selectedModelId: true,
        studentSummaryPrompt: true,
        reportModelId: true,
        runReportPrompt: true,
        chatModelId: true,
        chatPrompt: true,
        chatEnabled: true,
        updatedAt: true,
      },
    });
  } catch (error) {
    if (isModelConfigStorageUnavailableError(error)) {
      return null;
    }
    throw error;
  }
}

export async function readModelConfigPublicView() {
  try {
    const record = await readModelConfigRecord();
    return toPublicView(record);
  } catch {
    return {
      ...DEFAULT_MODEL_CONFIG_PUBLIC_VIEW,
    };
  }
}

export async function saveModelConfig(input: SaveModelConfigInput) {
  const selectedModelId = trimToNullable(input.selectedModelId);
  const studentSummaryPrompt = trimToNullable(input.studentSummaryPrompt);
  const reportModelId = trimToNullable(input.reportModelId);
  const runReportPrompt = trimToNullable(input.runReportPrompt);
  const chatModelId = trimToNullable(input.chatModelId);
  const chatPrompt = trimToNullable(input.chatPrompt);
  const chatEnabled = input.chatEnabled;
  const apiBaseUrlRaw = trimToNullable(input.apiBaseUrl);
  const apiKeyRaw = trimToNullable(input.apiKey);

  const updateData: Prisma.LlmModelConfigUpdateInput = {};
  const createData: Prisma.LlmModelConfigCreateInput = {
    singletonKey: LLM_MODEL_CONFIG_SINGLETON_KEY,
  };

  if (selectedModelId) {
    updateData.selectedModelId = selectedModelId;
    createData.selectedModelId = selectedModelId;
  }

  if (studentSummaryPrompt) {
    updateData.studentSummaryPrompt = studentSummaryPrompt;
    createData.studentSummaryPrompt = studentSummaryPrompt;
  }

  if (reportModelId) {
    updateData.reportModelId = reportModelId;
    createData.reportModelId = reportModelId;
  }

  if (runReportPrompt) {
    updateData.runReportPrompt = runReportPrompt;
    createData.runReportPrompt = runReportPrompt;
  }

  if (chatModelId) {
    updateData.chatModelId = chatModelId;
    createData.chatModelId = chatModelId;
  }

  if (chatPrompt) {
    updateData.chatPrompt = chatPrompt;
    createData.chatPrompt = chatPrompt;
  }

  if (chatEnabled !== undefined) {
    updateData.chatEnabled = chatEnabled;
    createData.chatEnabled = chatEnabled;
  }

  if (apiBaseUrlRaw) {
    const normalizedBaseUrl = normalizeOpenAICompatibleBaseUrl(apiBaseUrlRaw);
    updateData.apiBaseUrl = normalizedBaseUrl;
    createData.apiBaseUrl = normalizedBaseUrl;
  }

  if (apiKeyRaw) {
    const apiKeyEncrypted = encryptSecret(apiKeyRaw);
    updateData.apiKeyEncrypted = apiKeyEncrypted;
    createData.apiKeyEncrypted = apiKeyEncrypted;
  }

  if (Object.keys(updateData).length === 0) {
    throw new Error("未检测到可保存的配置项。");
  }

  const modelConfigDelegate = (prisma as unknown as {
    llmModelConfig?: ModelConfigDelegate;
  }).llmModelConfig;
  if (!modelConfigDelegate || typeof modelConfigDelegate.upsert !== "function") {
    throw new Error("模型配置存储尚未就绪，请先执行 Prisma Generate 并重启服务。");
  }

  try {
    await modelConfigDelegate.upsert({
      where: {
        singletonKey: LLM_MODEL_CONFIG_SINGLETON_KEY,
      },
      create: createData,
      update: updateData,
    });
  } catch (error) {
    if (isModelConfigStorageUnavailableError(error)) {
      throw new Error("模型配置存储尚未就绪，请先完成数据库迁移后重试。");
    }
    throw error;
  }

  return readModelConfigPublicView();
}

export async function resolveLlmConnection(input: {
  temporaryApiBaseUrl?: string | null;
  temporaryApiKey?: string | null;
}) {
  const record = await readModelConfigRecord();
  const decodedChatPrompt = decodeChatPromptConfig(record?.chatPrompt);

  const temporaryApiBaseUrl = trimToNullable(input.temporaryApiBaseUrl);
  const temporaryApiKey = trimToNullable(input.temporaryApiKey);
  const storedApiBaseUrl = trimToNullable(record?.apiBaseUrl);
  let storedApiKey: string | null = null;
  try {
    storedApiKey = trimToNullable(decryptSecret(record?.apiKeyEncrypted));
  } catch {
    throw new Error("已保存的 API Key 无法解密，请重新更新 Key。");
  }

  const effectiveApiBaseUrl = temporaryApiBaseUrl
    ? normalizeOpenAICompatibleBaseUrl(temporaryApiBaseUrl)
    : storedApiBaseUrl;
  const effectiveApiKey = temporaryApiKey || storedApiKey;

  if (!effectiveApiBaseUrl) {
    throw new Error("请先配置 API 地址。");
  }
  if (!effectiveApiKey) {
    throw new Error("请先配置 API Key。");
  }

  return {
    apiBaseUrl: effectiveApiBaseUrl,
    apiKey: effectiveApiKey,
    selectedModelId: trimToNullable(record?.selectedModelId),
    studentSummaryPrompt: trimToNullable(record?.studentSummaryPrompt) ?? "",
    reportModelId: trimToNullable(record?.reportModelId),
    runReportPrompt: trimToNullable(record?.runReportPrompt) ?? "",
    chatModelId: trimToNullable(record?.chatModelId),
    chatPrompt: decodedChatPrompt.prompt,
    chatEnabled: record?.chatEnabled ?? true,
    hasTemporaryApiBaseUrl: Boolean(temporaryApiBaseUrl),
    hasTemporaryApiKey: Boolean(temporaryApiKey),
  } satisfies ResolvedLlmConnection;
}
