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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type PromptConfigPayload = {
  selectedModelId: string | null;
  studentSummaryPrompt: string;
  reportModelId: string | null;
  runReportPrompt: string;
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

export function PromptConfigConsole() {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);

  const [models, setModels] = useState<ModelItem[]>([]);

  const [studentModelId, setStudentModelId] = useState("");
  const [studentSummaryPrompt, setStudentSummaryPrompt] = useState("");
  const [reportModelId, setReportModelId] = useState("");
  const [runReportPrompt, setRunReportPrompt] = useState("");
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

    for (const currentId of [studentModelId, reportModelId]) {
      const normalized = currentId.trim();
      if (!normalized || deduplicated.has(normalized)) {
        continue;
      }
      deduplicated.set(normalized, { id: normalized });
    }

    return [...deduplicated.values()];
  }, [models, reportModelId, studentModelId]);

  const studentModelIdInOptions = useMemo(() => {
    if (!studentModelId) {
      return "";
    }
    return modelOptions.some((item) => item.id === studentModelId) ? studentModelId : "";
  }, [modelOptions, studentModelId]);

  const reportModelIdInOptions = useMemo(() => {
    if (!reportModelId) {
      return "";
    }
    return modelOptions.some((item) => item.id === reportModelId) ? reportModelId : "";
  }, [modelOptions, reportModelId]);

  const statusBadges = useMemo(
    () => [
      {
        key: "studentPrompt",
        label: studentSummaryPrompt.trim() ? "单人总结已配置" : "单人总结未配置",
        className: studentSummaryPrompt.trim()
          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
          : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
      },
      {
        key: "reportPrompt",
        label: runReportPrompt.trim() ? "批次报告已配置" : "批次报告未配置",
        className: runReportPrompt.trim()
          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
          : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
      },
    ],
    [runReportPrompt, studentSummaryPrompt]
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

  const loadPromptConfig = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await requestJson<PromptConfigPayload>("/api/admin/prompt-config");
      setStudentModelId(payload.selectedModelId || "");
      setStudentSummaryPrompt(payload.studentSummaryPrompt || "");
      setReportModelId(payload.reportModelId || "");
      setRunReportPrompt(payload.runReportPrompt || "");
      setUpdatedAt(payload.updatedAt);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载报告生成配置失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPromptConfig();
    void loadModelList();
  }, [loadModelList, loadPromptConfig]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const modelId = studentModelId.trim();
    const studentPrompt = studentSummaryPrompt.trim();
    const reportModel = reportModelId.trim();
    const reportPrompt = runReportPrompt.trim();
    if (!studentPrompt) {
      toast.error("请填写单人总结 Prompt");
      return;
    }
    if (!reportPrompt) {
      toast.error("请填写批次汇总报告 Prompt");
      return;
    }

    const savePayload: {
      selectedModelId?: string;
      studentSummaryPrompt: string;
      reportModelId?: string;
      runReportPrompt: string;
    } = {
      studentSummaryPrompt: studentPrompt,
      runReportPrompt: reportPrompt,
    };

    if (modelId) {
      savePayload.selectedModelId = modelId;
    }
    if (reportModel) {
      savePayload.reportModelId = reportModel;
    }
    setSaving(true);
    try {
      const payload = await requestJson<PromptConfigPayload>("/api/admin/prompt-config", {
        method: "PUT",
        body: JSON.stringify(savePayload),
      });
      setStudentModelId(payload.selectedModelId || modelId || "");
      setStudentSummaryPrompt(payload.studentSummaryPrompt || studentPrompt);
      setReportModelId(payload.reportModelId || reportModel || "");
      setRunReportPrompt(payload.runReportPrompt || reportPrompt);
      setUpdatedAt(payload.updatedAt);
      toast.success("报告生成配置已保存");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存报告生成配置失败");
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
                <span className="text-sm font-medium text-foreground">报告生成</span>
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
                  onClick={() => void loadPromptConfig()}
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
              通过 Tab 管理报告生成场景的模型与 Prompt，保持执行逻辑和配置边界清晰。
            </p>
          </div>

          <form className="space-y-4 p-4 sm:p-5" onSubmit={handleSave}>
            <Tabs defaultValue="student" className="w-full">
              <TabsList className="h-9">
                <TabsTrigger value="student">单人总结</TabsTrigger>
                <TabsTrigger value="report">批次汇总报告</TabsTrigger>
              </TabsList>

              <TabsContent value="student" className="mt-4">
                <div className="space-y-3 rounded-md border p-3">
                  <ModelFieldRow
                    label="单个评论生成总结模型"
                    value={studentModelId}
                    valueInOptions={studentModelIdInOptions}
                    options={modelOptions}
                    onChange={setStudentModelId}
                  />
                  <div className="space-y-2">
                    <Label htmlFor="studentSummaryPrompt">Prompt</Label>
                    <Textarea
                      id="studentSummaryPrompt"
                      value={studentSummaryPrompt}
                      onChange={(event) => setStudentSummaryPrompt(event.target.value)}
                      className="h-[300px] min-h-[300px] max-h-[300px] resize-none overflow-y-auto [field-sizing:fixed]"
                      placeholder="可使用 {{context_json}} 占位符注入结构化数据。"
                    />
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="report" className="mt-4">
                <div className="space-y-3 rounded-md border p-3">
                  <ModelFieldRow
                    label="批次汇总报告模型"
                    value={reportModelId}
                    valueInOptions={reportModelIdInOptions}
                    options={modelOptions}
                    onChange={setReportModelId}
                  />
                  <div className="space-y-2">
                    <Label htmlFor="runReportPrompt">Prompt</Label>
                    <Textarea
                      id="runReportPrompt"
                      value={runReportPrompt}
                      onChange={(event) => setRunReportPrompt(event.target.value)}
                      className="h-[300px] min-h-[300px] max-h-[300px] resize-none overflow-y-auto [field-sizing:fixed]"
                      placeholder="可使用 {{context_json}} 占位符注入结构化数据。"
                    />
                  </div>
                </div>
              </TabsContent>

            </Tabs>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-muted-foreground">
                更新时间：{updatedAt ? formatDateTimeInAppTimezone(updatedAt) : "-"}
              </div>
              <Button type="submit" size="sm" disabled={saving || loading}>
                {saving ? "保存中..." : "保存报告生成配置"}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
