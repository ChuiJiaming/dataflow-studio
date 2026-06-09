"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { IconFilter, IconRefresh, IconSparkles } from "@tabler/icons-react";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type AssistantConfigPayload = {
  chatModelId: string | null;
  chatPrompt: string;
  chatEnabled: boolean;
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

function ModelFieldRow(props: {
  label: string;
  value: string;
  valueInOptions: string;
  options: ModelItem[];
  onChange: (value: string) => void;
}) {
  const { label, value, valueInOptions, options, onChange } = props;

  return (
    <div className="space-y-2">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="grid gap-2 lg:grid-cols-[1fr_280px]">
        <Select value={valueInOptions} onValueChange={(nextValue) => onChange(nextValue ?? "")}>
          <SelectTrigger className="!h-9 !min-h-9 w-full px-3 py-0 text-sm">
            <SelectValue placeholder="从模型列表选择" />
          </SelectTrigger>
          <SelectContent className="max-h-72" {...selectContentProps}>
            <SelectGroup>
              {options.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.id}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="手动输入模型 ID"
          className="h-9 text-sm"
        />
      </div>
    </div>
  );
}

function emitChatConfigChanged(nextEnabled: boolean) {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(
    new CustomEvent<{ chatEnabled: boolean }>("chat-config:changed", {
      detail: { chatEnabled: nextEnabled },
    })
  );
}

export function AssistantConfigConsole() {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [switchPending, setSwitchPending] = useState(false);

  const [models, setModels] = useState<ModelItem[]>([]);
  const [chatModelId, setChatModelId] = useState("");
  const [chatPrompt, setChatPrompt] = useState("");
  const [chatEnabled, setChatEnabled] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const modelOptions = useMemo(() => {
    const deduplicated = new Map<string, ModelItem>();
    for (const item of models) {
      const modelId = item.id?.trim();
      if (!modelId || deduplicated.has(modelId)) {
        continue;
      }
      deduplicated.set(modelId, { ...item, id: modelId });
    }

    const currentModel = chatModelId.trim();
    if (currentModel && !deduplicated.has(currentModel)) {
      deduplicated.set(currentModel, { id: currentModel });
    }

    return [...deduplicated.values()];
  }, [chatModelId, models]);

  const chatModelIdInOptions = useMemo(() => {
    if (!chatModelId) {
      return "";
    }
    return modelOptions.some((item) => item.id === chatModelId) ? chatModelId : "";
  }, [chatModelId, modelOptions]);

  const statusBadges = useMemo(
    () => [
      {
        key: "chatEnabled",
        label: chatEnabled ? "智能助手已开启" : "智能助手已关闭",
        className: chatEnabled
          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
          : "border-muted-foreground/30 bg-muted/40 text-muted-foreground",
      },
      {
        key: "chatPrompt",
        label: chatPrompt.trim() ? "助手 Prompt 已配置" : "助手 Prompt 未配置",
        className: chatPrompt.trim()
          ? "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300"
          : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
      },
    ],
    [chatEnabled, chatPrompt]
  );

  const loadModelList = useCallback(async () => {
    setLoadingModels(true);
    try {
      const payload = await requestJson<ModelListPayload>("/api/admin/model-config/models", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setModels(payload.items);
    } catch (error) {
      setModels([]);
      toast.error(error instanceof Error ? error.message : "加载模型列表失败");
    } finally {
      setLoadingModels(false);
    }
  }, []);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await requestJson<AssistantConfigPayload>("/api/admin/prompt-config");
      setChatModelId(payload.chatModelId || "");
      setChatPrompt(payload.chatPrompt || "");
      setChatEnabled(payload.chatEnabled !== false);
      setUpdatedAt(payload.updatedAt);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载智能助手配置失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
    void loadModelList();
  }, [loadConfig, loadModelList]);

  async function handleToggle(nextValue: boolean) {
    const previousValue = chatEnabled;
    setChatEnabled(nextValue);
    setSwitchPending(true);
    try {
      const payload = await requestJson<AssistantConfigPayload>("/api/admin/prompt-config", {
        method: "PUT",
        body: JSON.stringify({ chatEnabled: nextValue }),
      });
      const enabled = payload.chatEnabled !== false;
      setChatEnabled(enabled);
      setUpdatedAt(payload.updatedAt);
      emitChatConfigChanged(enabled);
      toast.success(enabled ? "智能助手已开启" : "智能助手已关闭");
    } catch (error) {
      setChatEnabled(previousValue);
      toast.error(error instanceof Error ? error.message : "更新智能助手开关失败");
    } finally {
      setSwitchPending(false);
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const modelId = chatModelId.trim();
    const promptValue = chatPrompt.trim();
    if (!promptValue) {
      toast.error("请填写智能助手 Prompt");
      return;
    }

    const savePayload: {
      chatModelId?: string;
      chatPrompt: string;
    } = {
      chatPrompt: promptValue,
    };

    if (modelId) {
      savePayload.chatModelId = modelId;
    }

    setSaving(true);
    try {
      const payload = await requestJson<AssistantConfigPayload>("/api/admin/prompt-config", {
        method: "PUT",
        body: JSON.stringify(savePayload),
      });
      const enabled = payload.chatEnabled !== false;
      setChatModelId(payload.chatModelId || modelId || "");
      setChatPrompt(payload.chatPrompt || promptValue);
      setChatEnabled(enabled);
      setUpdatedAt(payload.updatedAt);
      emitChatConfigChanged(enabled);
      toast.success("智能助手配置已保存");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存智能助手配置失败");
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
                <span className="text-sm font-medium text-foreground">智能助手</span>
                {statusBadges.map((item) => (
                  <Badge key={item.key} variant="outline" className={item.className}>
                    {item.label}
                  </Badge>
                ))}
              </div>
              <div
                data-slot="button-group"
                className="inline-flex items-center overflow-hidden rounded-lg border border-border/70"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-none"
                  onClick={() => void loadConfig()}
                  disabled={loading}
                >
                  <IconRefresh data-icon="inline-start" />
                  刷新配置
                </Button>
                <span className="h-3.5 w-px bg-border/80" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-none"
                  onClick={() => void loadModelList()}
                  disabled={loadingModels}
                >
                  <IconSparkles data-icon="inline-start" />
                  {loadingModels ? "拉取中..." : "刷新模型列表"}
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              维护智能助手的开关、模型和 Prompt。开关为即时生效，模型与 Prompt 通过保存按钮提交。
            </p>
          </div>

          <form className="space-y-4 p-4 sm:p-5" onSubmit={handleSave}>
            <div className="space-y-3 rounded-md border p-3">
              <div className="rounded-md border bg-muted/20 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <Label htmlFor="assistantEnabled">启用智能助手</Label>
                    <p className="text-xs text-muted-foreground">
                      关闭后会隐藏右下角入口并关闭分屏嵌入模式，切换即时生效。
                    </p>
                  </div>
                  <Switch
                    id="assistantEnabled"
                    checked={chatEnabled}
                    disabled={switchPending || loading}
                    onCheckedChange={handleToggle}
                  />
                </div>
              </div>

              <ModelFieldRow
                label="智能助手模型"
                value={chatModelId}
                valueInOptions={chatModelIdInOptions}
                options={modelOptions}
                onChange={setChatModelId}
              />

              <div className="space-y-2">
                <Label htmlFor="chatPrompt">智能助手 Prompt</Label>
                <Textarea
                  id="chatPrompt"
                  value={chatPrompt}
                  onChange={(event) => setChatPrompt(event.target.value)}
                  className="h-[300px] min-h-[300px] max-h-[300px] resize-none overflow-y-auto [field-sizing:fixed]"
                  placeholder="可使用 {{page_context}} 与 {{latest_run_context}} 占位符注入上下文。"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-muted-foreground">
                更新时间：{updatedAt ? formatDateTimeInAppTimezone(updatedAt) : "-"}
              </div>
              <Button type="submit" size="sm" disabled={saving || loading || switchPending}>
                {saving ? "保存中..." : "保存智能助手配置"}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
