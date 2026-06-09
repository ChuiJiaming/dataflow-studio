"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { IconBolt, IconFilter, IconRefresh, IconShieldLock } from "@tabler/icons-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type ModelConfigPayload = {
  hasApiBaseUrl: boolean;
  apiBaseUrlMasked: string | null;
  hasApiKey: boolean;
  apiKeyMasked: string | null;
  selectedModelId: string | null;
  updatedAt: string | null;
};

type ModelItem = {
  id: string;
  createdAt?: number;
  ownedBy?: string;
};

type ModelListPayload = {
  items: ModelItem[];
};

type TestPayload = {
  connected: boolean;
  modelId: string;
  latencyMs: number;
  preview: string;
};

type ModelUsagePayload = {
  totals: {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    firstAt: string | null;
    lastAt: string | null;
  };
  byModel: Array<{
    modelId: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  }>;
  byCallType: Array<{
    callType: "STUDENT_SUMMARY" | "RUN_REPORT" | "CHAT_ASSISTANT";
    calls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  }>;
  assistant: {
    totalRequests: number;
    autoDirectHits: number;
    llmInferenceCalls: number;
    llmInferenceTokens: number;
    otherRequests: number;
  };
};

const selectContentProps = {
  side: "bottom" as const,
  sideOffset: 6,
  align: "start" as const,
  alignItemWithTrigger: false,
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  const body = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok || !body.success) {
    throw new Error(body.error?.message || `Request failed (${response.status})`);
  }

  return body.data;
}

export function ModelConfigConsole() {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [listingModels, setListingModels] = useState(false);
  const [loadingUsage, setLoadingUsage] = useState(false);

  const [config, setConfig] = useState<ModelConfigPayload | null>(null);
  const [models, setModels] = useState<ModelItem[]>([]);
  const [testResult, setTestResult] = useState<TestPayload | null>(null);
  const [usagePayload, setUsagePayload] = useState<ModelUsagePayload | null>(null);

  const [selectedModelId, setSelectedModelId] = useState("");

  const [editingApiBaseUrl, setEditingApiBaseUrl] = useState(false);
  const [editingApiKey, setEditingApiKey] = useState(false);
  const [draftApiBaseUrl, setDraftApiBaseUrl] = useState("");
  const [draftApiKey, setDraftApiKey] = useState("");

  const connectionPayload = useMemo(() => {
    const payload: {
      apiBaseUrl?: string;
      apiKey?: string;
    } = {};

    if (editingApiBaseUrl && draftApiBaseUrl.trim()) {
      payload.apiBaseUrl = draftApiBaseUrl.trim();
    }
    if (editingApiKey && draftApiKey.trim()) {
      payload.apiKey = draftApiKey.trim();
    }

    return payload;
  }, [draftApiBaseUrl, draftApiKey, editingApiBaseUrl, editingApiKey]);

  const modelOptions = useMemo(() => {
    const deduplicated = new Map<string, ModelItem>();
    for (const item of models) {
      const modelId = item.id?.trim();
      if (!modelId || deduplicated.has(modelId)) {
        continue;
      }
      deduplicated.set(modelId, {
        ...item,
        id: modelId,
      });
    }

    const currentSelected = selectedModelId.trim();
    if (currentSelected && !deduplicated.has(currentSelected)) {
      deduplicated.set(currentSelected, { id: currentSelected });
    }

    return [...deduplicated.values()];
  }, [models, selectedModelId]);

  const selectedModelIdInOptions = useMemo(() => {
    if (!selectedModelId) {
      return "";
    }
    return modelOptions.some((item) => item.id === selectedModelId) ? selectedModelId : "";
  }, [modelOptions, selectedModelId]);

  const statusBadges = useMemo(
    () => [
      {
        key: "apiBaseUrl",
        label: config?.hasApiBaseUrl ? "已配置地址" : "未配置地址",
        className: config?.hasApiBaseUrl
          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
          : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
      },
      {
        key: "apiKey",
        label: config?.hasApiKey ? "已配置密钥" : "未配置密钥",
        className: config?.hasApiKey
          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
          : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
      },
      {
        key: "fallbackModel",
        label: selectedModelId.trim() ? "已设置默认模型" : "未设置默认模型",
        className: selectedModelId.trim()
          ? "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300"
          : "border-muted-foreground/30 bg-muted/40 text-muted-foreground",
      },
    ],
    [config?.hasApiBaseUrl, config?.hasApiKey, selectedModelId]
  );

  const callTypeLabelMap: Record<"STUDENT_SUMMARY" | "RUN_REPORT" | "CHAT_ASSISTANT", string> = {
    STUDENT_SUMMARY: "单人总结",
    RUN_REPORT: "批次报告",
    CHAT_ASSISTANT: "智能助手",
  };

  async function fetchModelList(options?: {
    silent?: boolean;
    payload?: {
      apiBaseUrl?: string;
      apiKey?: string;
    };
  }) {
    const silent = options?.silent ?? false;
    const requestPayload = options?.payload ?? connectionPayload;

    setListingModels(true);
    try {
      const payload = await requestJson<ModelListPayload>("/api/admin/model-config/models", {
        method: "POST",
        body: JSON.stringify(requestPayload),
      });
      setModels(payload.items);
      if (!selectedModelId.trim() && payload.items.length > 0) {
        setSelectedModelId(payload.items[0]?.id ?? "");
      }

      if (!silent) {
        if (payload.items.length === 0) {
          toast.warning("未获取到可用模型");
        } else {
          toast.success(`已获取 ${payload.items.length} 个模型`);
        }
      }
    } catch (error) {
      if (!silent) {
        toast.error(error instanceof Error ? error.message : "获取模型列表失败");
      }
    } finally {
      setListingModels(false);
    }
  }

  const loadUsage = useCallback(async () => {
    setLoadingUsage(true);
    try {
      const payload = await requestJson<ModelUsagePayload>("/api/admin/model-usage");
      setUsagePayload(payload);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载模型用量统计失败");
      setUsagePayload(null);
    } finally {
      setLoadingUsage(false);
    }
  }, []);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await requestJson<ModelConfigPayload>("/api/admin/model-config");
      setConfig(payload);
      setSelectedModelId(payload.selectedModelId || "");
      setEditingApiBaseUrl(false);
      setEditingApiKey(false);
      setDraftApiBaseUrl("");
      setDraftApiKey("");

      if (payload.hasApiBaseUrl && payload.hasApiKey) {
        try {
          const modelPayload = await requestJson<ModelListPayload>("/api/admin/model-config/models", {
            method: "POST",
            body: JSON.stringify({}),
          });
          setModels(modelPayload.items);
          if (!payload.selectedModelId?.trim() && modelPayload.items.length > 0) {
            setSelectedModelId(modelPayload.items[0]?.id ?? "");
          }
        } catch {
          setModels([]);
        }
      } else {
        setModels([]);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载模型配置失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  async function handleTestConnection() {
    const resolvedModelId = selectedModelId.trim() || models[0]?.id?.trim() || "";
    if (!resolvedModelId) {
      toast.error("请先选择或输入模型 ID");
      return;
    }

    setTesting(true);
    try {
      const payload = await requestJson<TestPayload>("/api/admin/model-config/test", {
        method: "POST",
        body: JSON.stringify({
          ...connectionPayload,
          modelId: resolvedModelId,
        }),
      });
      setTestResult(payload);
      if (!selectedModelId.trim()) {
        setSelectedModelId(resolvedModelId);
      }
      toast.success("模型连接测试成功");
    } catch (error) {
      setTestResult(null);
      toast.error(error instanceof Error ? error.message : "连接测试失败");
    } finally {
      setTesting(false);
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const modelId = selectedModelId.trim();
    const savePayload: {
      selectedModelId?: string;
      apiBaseUrl?: string;
      apiKey?: string;
    } = {};

    if (modelId) {
      savePayload.selectedModelId = modelId;
    }
    if (editingApiBaseUrl && draftApiBaseUrl.trim()) {
      savePayload.apiBaseUrl = draftApiBaseUrl.trim();
    }
    if (editingApiKey && draftApiKey.trim()) {
      savePayload.apiKey = draftApiKey.trim();
    }

    if (Object.keys(savePayload).length === 0) {
      toast.info("未检测到可保存的配置项");
      return;
    }

    setSaving(true);
    try {
      const payload = await requestJson<ModelConfigPayload>("/api/admin/model-config", {
        method: "PUT",
        body: JSON.stringify(savePayload),
      });
      setConfig(payload);
      setSelectedModelId(payload.selectedModelId || modelId || "");
      setEditingApiBaseUrl(false);
      setEditingApiKey(false);
      setDraftApiBaseUrl("");
      setDraftApiKey("");
      toast.success("模型配置已保存");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存模型配置失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconFilter className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">模型配置</span>
                {statusBadges.map((item) => (
                  <Badge key={item.key} variant="outline" className={item.className}>
                    {item.label}
                  </Badge>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadConfig()}
                disabled={loading}
              >
                <IconRefresh data-icon="inline-start" />
                刷新
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              这里仅管理网关连接、默认 fallback 模型与用量统计；报告与智能助手场景模型请在「报告生成 / 智能助手」中维护。
            </p>
          </div>

          <form className="space-y-4 p-4 sm:p-5" onSubmit={handleSave}>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2 rounded-md border p-3">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="apiBaseUrl">API 地址（OpenAI 兼容）</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingApiBaseUrl((prev) => !prev);
                      setDraftApiBaseUrl("");
                    }}
                  >
                    {editingApiBaseUrl ? "取消编辑" : "编辑地址"}
                  </Button>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 font-mono text-xs text-muted-foreground">
                  {config?.apiBaseUrlMasked || "未配置"}
                </div>
                {editingApiBaseUrl ? (
                  <Input
                    id="apiBaseUrl"
                    value={draftApiBaseUrl}
                    onChange={(event) => setDraftApiBaseUrl(event.target.value)}
                    placeholder="https://gateway.example.com/v1"
                    className="h-9"
                  />
                ) : null}
              </div>

              <div className="space-y-2 rounded-md border p-3">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="apiKey">API Key</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingApiKey((prev) => !prev);
                      setDraftApiKey("");
                    }}
                  >
                    {editingApiKey ? "取消更新" : "更新 Key"}
                  </Button>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 font-mono text-xs text-muted-foreground">
                  {config?.apiKeyMasked || "未配置"}
                </div>
                {editingApiKey ? (
                  <Input
                    id="apiKey"
                    value={draftApiKey}
                    onChange={(event) => setDraftApiKey(event.target.value)}
                    placeholder="sk-..."
                    className="h-9"
                  />
                ) : null}
              </div>
            </div>

            <div className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>模型拉取与连接测试</Label>
                <div
                  data-slot="button-group"
                  className="inline-flex items-center overflow-hidden rounded-lg border border-border/70"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="rounded-none"
                    onClick={() => void fetchModelList()}
                    disabled={listingModels}
                  >
                    <IconRefresh data-icon="inline-start" />
                    {listingModels ? "拉取中..." : "拉取模型列表"}
                  </Button>
                  <span className="h-3.5 w-px bg-border/80" />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="rounded-none"
                    onClick={() => void handleTestConnection()}
                    disabled={testing}
                  >
                    <IconBolt data-icon="inline-start" />
                    {testing ? "测试中..." : "测试连接"}
                  </Button>
                </div>
              </div>
              {testResult ? (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                  连接成功：模型 {testResult.modelId}，耗时 {testResult.latencyMs} ms，返回示例「
                  {testResult.preview || "-"}」
                </div>
              ) : null}
            </div>

            <div className="space-y-2 rounded-md border p-3">
              <Label className="text-sm">默认 fallback 模型</Label>
              <div className="grid gap-2 lg:grid-cols-[1fr_280px]">
                <Select value={selectedModelIdInOptions} onValueChange={(value) => setSelectedModelId(value ?? "")}>
                  <SelectTrigger className="!h-9 !min-h-9 w-full px-3 py-0 text-sm">
                    <SelectValue placeholder="从模型列表选择" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72" {...selectContentProps}>
                    <SelectGroup>
                      {modelOptions.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.id}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Input
                  value={selectedModelId}
                  onChange={(event) => setSelectedModelId(event.target.value)}
                  placeholder="手动输入模型 ID"
                  className="h-9 text-sm"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                当场景模型未设置时，系统会回退到该默认模型。
              </p>
            </div>

            <div className="rounded-md border p-3">
              <div className="mb-3 flex items-center justify-between gap-2">
                <Label className="text-sm">模型 Token 用量统计（全局，全部历史）</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void loadUsage()}
                  disabled={loadingUsage}
                >
                  <IconRefresh data-icon="inline-start" />
                  {loadingUsage ? "刷新中..." : "刷新统计"}
                </Button>
              </div>
              {usagePayload ? (
                <div className="space-y-3 text-xs text-muted-foreground">
                  <div className="grid gap-2 md:grid-cols-4">
                    <div className="rounded-md border bg-muted/20 px-3 py-2">
                      调用次数：<span className="font-medium text-foreground">{usagePayload.totals.calls}</span>
                    </div>
                    <div className="rounded-md border bg-muted/20 px-3 py-2">
                      输入 Tokens：
                      <span className="font-medium text-foreground">{usagePayload.totals.inputTokens}</span>
                    </div>
                    <div className="rounded-md border bg-muted/20 px-3 py-2">
                      输出 Tokens：
                      <span className="font-medium text-foreground">{usagePayload.totals.outputTokens}</span>
                    </div>
                    <div className="rounded-md border bg-muted/20 px-3 py-2">
                      总 Tokens：<span className="font-medium text-foreground">{usagePayload.totals.totalTokens}</span>
                    </div>
                  </div>
                  <div className="text-[11px]">
                    统计区间：{usagePayload.totals.firstAt ? formatDateTimeInAppTimezone(usagePayload.totals.firstAt) : "-"}
                    {" ~ "}
                    {usagePayload.totals.lastAt ? formatDateTimeInAppTimezone(usagePayload.totals.lastAt) : "-"}
                  </div>
                  <div className="rounded-md border p-2">
                    <div className="mb-1 text-[11px] font-medium text-foreground">智能助手调用口径</div>
                    <div className="grid gap-2 md:grid-cols-4">
                      <div className="rounded-md border bg-muted/20 px-3 py-2">
                        总请求数：
                        <span className="font-medium text-foreground"> {usagePayload.assistant.totalRequests}</span>
                      </div>
                      <div className="rounded-md border bg-muted/20 px-3 py-2">
                        自动直连（0 Token）：
                        <span className="font-medium text-foreground"> {usagePayload.assistant.autoDirectHits}</span>
                      </div>
                      <div className="rounded-md border bg-muted/20 px-3 py-2">
                        LLM 推断次数：
                        <span className="font-medium text-foreground"> {usagePayload.assistant.llmInferenceCalls}</span>
                      </div>
                      <div className="rounded-md border bg-muted/20 px-3 py-2">
                        LLM 推断 Tokens：
                        <span className="font-medium text-foreground"> {usagePayload.assistant.llmInferenceTokens}</span>
                      </div>
                    </div>
                    {usagePayload.assistant.otherRequests > 0 ? (
                      <div className="mt-2 text-[11px] text-muted-foreground">
                        其他请求（中断/失败等）：{usagePayload.assistant.otherRequests}
                      </div>
                    ) : null}
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <div className="rounded-md border p-2">
                      <div className="mb-1 text-[11px] font-medium text-foreground">按调用类型</div>
                      <div className="space-y-1">
                        {usagePayload.byCallType.map((item) => (
                          <div key={item.callType} className="flex items-center justify-between">
                            <span>{callTypeLabelMap[item.callType]}</span>
                            <span className="font-medium text-foreground">{item.totalTokens} tokens</span>
                          </div>
                        ))}
                        {usagePayload.byCallType.length === 0 ? (
                          <div className="text-muted-foreground">暂无业务调用数据</div>
                        ) : null}
                      </div>
                    </div>
                    <div className="rounded-md border p-2">
                      <div className="mb-1 text-[11px] font-medium text-foreground">按模型</div>
                      <div className="space-y-1">
                        {usagePayload.byModel.slice(0, 8).map((item) => (
                          <div key={item.modelId} className="flex items-center justify-between gap-2">
                            <span className="truncate">{item.modelId}</span>
                            <span className="shrink-0 font-medium text-foreground">
                              {item.totalTokens} tokens
                            </span>
                          </div>
                        ))}
                        {usagePayload.byModel.length === 0 ? (
                          <div className="text-muted-foreground">暂无业务调用数据</div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">暂无统计数据</div>
              )}
              <div className="mt-2 text-xs text-muted-foreground">
                更新时间：{config?.updatedAt ? formatDateTimeInAppTimezone(config.updatedAt) : "-"}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                <IconShieldLock className="size-3.5" />
                服务端不会返回明文 Key 与完整地址，审计日志仅记录脱敏值。
              </div>
              <Button type="submit" size="sm" disabled={saving || loading}>
                {saving ? "保存中..." : "保存模型配置"}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
