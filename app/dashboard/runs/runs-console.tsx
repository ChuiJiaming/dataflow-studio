"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  IconDownload,
  IconEye,
  IconFileText,
  IconFilter,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { parseAsString, parseAsStringEnum, useQueryStates } from "nuqs";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { useDashboardViewer } from "@/components/dashboard-viewer-provider";
import {
  canWriteBusinessByRole,
  isCollegeRestrictedRole,
  resolveEffectiveAppRole,
} from "@/lib/role-scope";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type TaskOption = {
  id: string;
  taskName: string;
};

type RunListItem = {
  id: string;
  runNo: string;
  status: "PENDING" | "RUNNING" | "SUCCESS" | "FAILED";
  aiStatus:
    | "NOT_STARTED"
    | "QUEUED"
    | "PROCESSING"
    | "SUCCESS"
    | "PARTIAL"
    | "FAILED"
    | "SKIPPED"
    | "CANCELED";
  startedAt?: string | null;
  finishedAt?: string | null;
  lastCompletedAt?: string | null;
  totalDurationMs?: number | null;
  canViewReport?: boolean;
  triggeredBy?: string | null;
  triggeredByName?: string | null;
  candidateCount?: number;
  task: {
    id: string;
    taskName: string;
  };
  _count: {
    results: number;
  };
};

type RunAiReportPreviewPayload = {
  runId: string;
  runNo: string;
  taskName: string;
  status:
    | "NOT_STARTED"
    | "QUEUED"
    | "PROCESSING"
    | "SUCCESS"
    | "PARTIAL"
    | "FAILED"
    | "SKIPPED"
    | "CANCELED";
  reportText: string | null;
  finishedAt: string | null;
};

const compactSelectTriggerClassName = "!h-9 !min-h-9 px-3 py-0";
const compactSelectContentProps = {
  side: "bottom" as const,
  sideOffset: 6,
  align: "start" as const,
  alignItemWithTrigger: false,
};

const runStatusLabelMap: Record<RunListItem["status"], string> = {
  SUCCESS: "成功",
  FAILED: "失败",
  RUNNING: "运行中",
  PENDING: "排队中",
};
const aiStatusLabelMap: Record<RunListItem["aiStatus"], string> = {
  NOT_STARTED: "未开始",
  QUEUED: "排队中",
  PROCESSING: "处理中",
  SUCCESS: "成功",
  PARTIAL: "部分成功",
  FAILED: "失败",
  SKIPPED: "已跳过",
  CANCELED: "已终止",
};
const runStatusFilterValues = [
  "all",
  "SUCCESS",
  "FAILED",
  "RUNNING",
  "PENDING",
] as const;
type RunStatusFilter = (typeof runStatusFilterValues)[number];

function runStatusBadgeClass(status: RunListItem["status"]) {
  switch (status) {
    case "SUCCESS":
      return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
    case "FAILED":
      return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
    case "RUNNING":
      return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
    case "PENDING":
      return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-500/30 dark:bg-slate-500/10 dark:text-slate-300";
    default:
      return "";
  }
}

function aiStatusBadgeClass(status: RunListItem["aiStatus"]) {
  switch (status) {
    case "SUCCESS":
      return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
    case "PARTIAL":
      return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
    case "FAILED":
      return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
    case "CANCELED":
      return "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300";
    case "QUEUED":
    case "PROCESSING":
      return "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300";
    case "SKIPPED":
      return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-500/30 dark:bg-slate-500/10 dark:text-slate-300";
    case "NOT_STARTED":
    default:
      return "border-muted bg-muted/20 text-muted-foreground";
  }
}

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

function displayDate(value?: string | null) {
  return formatDateTimeInAppTimezone(value);
}

function formatDuration(durationMs: number) {
  if (durationMs < 1_000) {
    return "小于 1 秒";
  }

  const totalSeconds = Math.floor(durationMs / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}小时 ${minutes}分 ${seconds}秒`;
  }
  if (minutes > 0) {
    return `${minutes}分 ${seconds}秒`;
  }
  return `${seconds}秒`;
}

function displayDurationMs(durationMs?: number | null) {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs)) {
    return "-";
  }
  return formatDuration(Math.max(0, durationMs));
}

function buildAiReportPreviewText(reportText: string | null | undefined) {
  if (!reportText) {
    return "";
  }

  const normalized = reportText.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return "";
  }

  const analysisHeadingMatch = normalized.match(
    /(?:^|\n)\s*(?:#{1,6}\s*)?(?:[一二三四五六七八九十]+[、.．]?\s*)?批次综合分析[^\n]*/i
  );
  if (analysisHeadingMatch?.index !== undefined) {
    const sliced = normalized.slice(analysisHeadingMatch.index).trim();
    if (sliced) {
      return sliced;
    }
  }

  return normalized;
}

function parseDownloadFileName(contentDisposition: string | null) {
  if (!contentDisposition) return null;
  const utf8Name = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (utf8Name) {
    return decodeURIComponent(utf8Name);
  }
  const fallbackName = contentDisposition.match(/filename="?([^"]+)"?/i)?.[1];
  return fallbackName || null;
}

export function RunsConsole() {
  const viewer = useDashboardViewer();
  const appRole = useMemo(() => resolveEffectiveAppRole(viewer.roleCodes), [viewer.roleCodes]);
  const canWriteBusiness = canWriteBusinessByRole(appRole);
  const isCollegeRestricted = isCollegeRestrictedRole(appRole);
  const router = useRouter();
  const [tasks, setTasks] = useState<TaskOption[]>([]);
  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [exportingRunId, setExportingRunId] = useState<string | null>(null);
  const [exportingWordRunId, setExportingWordRunId] = useState<string | null>(null);
  const [deletingRunId, setDeletingRunId] = useState<string | null>(null);
  const [runDeleteTarget, setRunDeleteTarget] = useState<RunListItem | null>(null);
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportPreview, setReportPreview] = useState<RunAiReportPreviewPayload | null>(null);
  const [reportPreviewError, setReportPreviewError] = useState<string | null>(null);

  const [queryFilters, setQueryFilters] = useQueryStates(
    {
      status: parseAsStringEnum([...runStatusFilterValues]).withDefault("all"),
      taskId: parseAsString.withDefault("all"),
    },
    {
      history: "replace",
    }
  );

  const hasRunFilters =
    queryFilters.status !== "all" || (!isCollegeRestricted && queryFilters.taskId !== "all");
  const selectedRunStatusLabel =
    queryFilters.status === "all"
      ? "全部状态"
      : runStatusLabelMap[queryFilters.status as RunListItem["status"]] || queryFilters.status;
  const selectedRunTaskLabel =
    queryFilters.taskId === "all"
      ? "全部任务"
      : tasks.find((task) => task.id === queryFilters.taskId)?.taskName || "全部任务";
  const normalizedTaskId =
    queryFilters.taskId !== "all" && /^\d+$/.test(queryFilters.taskId)
      ? queryFilters.taskId
      : "all";
  const reportPreviewText = useMemo(
    () => buildAiReportPreviewText(reportPreview?.reportText),
    [reportPreview?.reportText]
  );

  const loadTasks = useCallback(async () => {
    if (isCollegeRestricted) {
      setTasks([]);
      return;
    }

    setLoadingTasks(true);
    try {
      const payload = await requestJson<{ items: TaskOption[] }>(
        "/api/stat/tasks?page=1&pageSize=100"
      );
      setTasks(payload.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载任务失败");
    } finally {
      setLoadingTasks(false);
    }
  }, [isCollegeRestricted]);

  const loadRuns = useCallback(async () => {
    setLoadingRuns(true);
    try {
      const search = new URLSearchParams({
        page: "1",
        pageSize: "30",
      });

      if (queryFilters.status !== "all") {
        search.set("status", queryFilters.status);
      }
      if (normalizedTaskId !== "all") {
        search.set("taskId", normalizedTaskId);
      }

      const payload = await requestJson<{
        items: RunListItem[];
      }>(`/api/stat/runs?${search.toString()}`);
      setRuns(payload.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载批次失败");
    } finally {
      setLoadingRuns(false);
    }
  }, [queryFilters.status, normalizedTaskId]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    if (!isCollegeRestricted) {
      return;
    }
    if (queryFilters.taskId === "all") {
      return;
    }
    void setQueryFilters({
      taskId: "all",
    });
  }, [isCollegeRestricted, queryFilters.taskId, setQueryFilters]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  const totalCount = useMemo(() => runs.length, [runs.length]);

  async function handleDirectExport(run: RunListItem) {
    if ((run.candidateCount ?? 0) <= 0) {
      toast.error("当前批次匹配学生为 0，无法导出名单");
      return;
    }

    setExportingRunId(run.id);
    try {
      const response = await fetch(`/api/stat/runs/${run.id}/candidate-export`, {
        method: "GET",
        cache: "no-store",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(payload?.error?.message || "导出候选名单失败");
      }

      const blob = await response.blob();
      const fileName =
        parseDownloadFileName(response.headers.get("content-disposition")) ||
        `run-${run.runNo}-candidate-list.csv`;
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(objectUrl);
      toast.success("候选名单已下载");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导出候选名单失败");
    } finally {
      setExportingRunId(null);
    }
  }

  async function handleOpenReport(run: RunListItem) {
    setReportSheetOpen(true);
    setReportLoading(true);
    setReportPreviewError(null);
    setReportPreview({
      runId: run.id,
      runNo: run.runNo,
      taskName: run.task.taskName,
      status: run.aiStatus,
      reportText: null,
      finishedAt: run.lastCompletedAt ?? null,
    });

    try {
      const payload = await requestJson<RunAiReportPreviewPayload>(`/api/stat/runs/${run.id}/ai-report`);
      if (!payload.reportText?.trim()) {
        throw new Error("该批次暂无可预览的总结报告。");
      }
      setReportPreview(payload);
    } catch (error) {
      setReportPreviewError(error instanceof Error ? error.message : "加载报告失败");
    } finally {
      setReportLoading(false);
    }
  }

  async function handleExportWordReport(run: RunListItem) {
    setExportingWordRunId(run.id);
    try {
      const response = await fetch(`/api/stat/runs/${run.id}/ai-report/docx`, {
        method: "GET",
        cache: "no-store",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(payload?.error?.message || "下载 Word 报告失败");
      }

      const blob = await response.blob();
      const fileName =
        parseDownloadFileName(response.headers.get("content-disposition")) ||
        `run-${run.runNo}-ai-report.docx`;
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(objectUrl);
      toast.success("Word 报告已下载");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "下载 Word 报告失败");
    } finally {
      setExportingWordRunId(null);
    }
  }

  function handleDeleteRun(run: RunListItem) {
    if (!canWriteBusiness) {
      toast.error("当前角色为只读权限，无法删除批次");
      return;
    }
    setRunDeleteTarget(run);
  }

  async function handleConfirmDeleteRun() {
    if (!canWriteBusiness) {
      return;
    }
    if (!runDeleteTarget) {
      return;
    }

    const target = runDeleteTarget;
    setDeletingRunId(target.id);

    try {
      await requestJson<{ id: string; runNo: string; deleted: boolean }>(
        `/api/stat/runs/${target.id}`,
        {
          method: "DELETE",
        }
      );
      toast.success(`批次 ${target.runNo} 已删除`);
      setRunDeleteTarget(null);
      await loadRuns();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除批次失败");
    } finally {
      setDeletingRunId(null);
    }
  }

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <IconFilter className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">执行批次列表</span>
              <Badge variant="secondary" className="ml-2 text-xs">
                共 {totalCount} 条
              </Badge>
              {hasRunFilters ? (
                <Badge variant="outline" className="text-xs">
                  已筛选
                </Badge>
              ) : null}
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <div className="w-full sm:w-[150px]">
                <Label
                  htmlFor="runStatusFilter"
                  className="mb-1 block text-[11px] text-muted-foreground"
                >
                  统计状态
                </Label>
                <Select
                  value={queryFilters.status}
                  onValueChange={(value) =>
                    void setQueryFilters({
                      status: (value || "all") as RunStatusFilter,
                    })
                  }
                >
                  <SelectTrigger
                    id="runStatusFilter"
                    className={`${compactSelectTriggerClassName} w-full`}
                  >
                    <span className="truncate text-left">{selectedRunStatusLabel}</span>
                  </SelectTrigger>
                  <SelectContent {...compactSelectContentProps}>
                    <SelectItem value="all">全部状态</SelectItem>
                    <SelectItem value="SUCCESS">成功</SelectItem>
                    <SelectItem value="FAILED">失败</SelectItem>
                    <SelectItem value="RUNNING">运行中</SelectItem>
                    <SelectItem value="PENDING">排队中</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {!isCollegeRestricted ? (
                <div className="w-full sm:w-[280px]">
                  <Label
                    htmlFor="runTaskFilter"
                    className="mb-1 block text-[11px] text-muted-foreground"
                  >
                    任务
                  </Label>
                  <Select
                    value={queryFilters.taskId}
                    disabled={loadingTasks}
                    onValueChange={(value) =>
                      void setQueryFilters({
                        taskId: value || "all",
                      })
                    }
                  >
                    <SelectTrigger
                      id="runTaskFilter"
                      className={`${compactSelectTriggerClassName} w-full`}
                    >
                      <span className="truncate text-left">{selectedRunTaskLabel}</span>
                    </SelectTrigger>
                    <SelectContent {...compactSelectContentProps}>
                      <SelectItem value="all">全部任务</SelectItem>
                      {tasks.map((task) => (
                        <SelectItem key={task.id} value={task.id}>
                          {task.taskName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              {hasRunFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="清除筛选"
                  className="size-8 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                  onClick={() => void setQueryFilters({ status: "all", taskId: "all" })}
                >
                  <IconX className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-[1260px] w-full">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    批次号
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    任务
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    统计状态
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    AI处理状态
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    匹配学生数
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    参与计算学生数
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    触发人
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    总耗时
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {runs.map((run) => (
                  <tr key={run.id} className="transition-colors hover:bg-muted/50">
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs font-mono text-foreground">
                      {run.runNo}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                      {run.task.taskName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm">
                      <Badge variant="outline" className={runStatusBadgeClass(run.status)}>
                        {runStatusLabelMap[run.status]}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm">
                      <Badge variant="outline" className={aiStatusBadgeClass(run.aiStatus)}>
                        {aiStatusLabelMap[run.aiStatus]}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                      {run.candidateCount ?? 0}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                      {run._count.results}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm text-muted-foreground">
                      {run.triggeredByName || "-"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm text-muted-foreground">
                      {displayDurationMs(run.totalDurationMs)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <div
                        data-slot="button-group"
                        className="inline-flex items-center overflow-hidden rounded-lg border border-border/70"
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="rounded-none"
                          onClick={() => router.push(`/dashboard/runs/${run.id}`)}
                          disabled={
                            deletingRunId === run.id ||
                            exportingRunId === run.id ||
                            exportingWordRunId === run.id
                          }
                        >
                          <IconEye data-icon="inline-start" />
                          详情
                        </Button>
                        <span className="h-3.5 w-px bg-border/80" />
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="rounded-none"
                          disabled={
                            (run.candidateCount ?? 0) <= 0 ||
                            exportingRunId === run.id ||
                            deletingRunId === run.id ||
                            exportingWordRunId === run.id
                          }
                          onClick={() => void handleDirectExport(run)}
                        >
                          <IconDownload data-icon="inline-start" />
                          {exportingRunId === run.id ? "导出中" : "名单"}
                        </Button>
                        <span className="h-3.5 w-px bg-border/80" />
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="rounded-none"
                          disabled={
                            !run.canViewReport ||
                            Boolean(deletingRunId) ||
                            exportingRunId === run.id ||
                            exportingWordRunId === run.id
                          }
                          onClick={() => void handleOpenReport(run)}
                        >
                          <IconFileText data-icon="inline-start" />
                          报告
                        </Button>
                        <span className="h-3.5 w-px bg-border/80" />
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="rounded-none"
                          disabled={
                            !run.canViewReport ||
                            Boolean(deletingRunId) ||
                            exportingRunId === run.id ||
                            exportingWordRunId === run.id
                          }
                          onClick={() => void handleExportWordReport(run)}
                        >
                          <IconDownload data-icon="inline-start" />
                          {exportingWordRunId === run.id ? "下载中" : "Word"}
                        </Button>
                        {canWriteBusiness ? (
                          <>
                            <span className="h-3.5 w-px bg-border/80" />
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              className="rounded-none text-destructive hover:bg-destructive/10 hover:text-destructive"
                              disabled={
                                Boolean(deletingRunId) ||
                                exportingRunId === run.id ||
                                exportingWordRunId === run.id
                              }
                              onClick={() => handleDeleteRun(run)}
                            >
                              <IconTrash data-icon="inline-start" />
                              {deletingRunId === run.id ? "删除中" : "删除"}
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}

                {runs.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center text-sm text-muted-foreground" colSpan={9}>
                      {loadingRuns ? "加载批次中..." : "暂无批次数据"}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        <Sheet
          open={reportSheetOpen}
          onOpenChange={(open) => {
            setReportSheetOpen(open);
            if (!open) {
              setReportPreviewError(null);
            }
          }}
        >
          <SheetContent
            side="right"
            className="w-full overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-6xl"
          >
            <SheetHeader className="gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
                <div>
                  <SheetTitle>总结报告预览</SheetTitle>
                  <SheetDescription>
                    {reportPreview?.runNo
                      ? `批次 ${reportPreview.runNo} · ${displayDate(reportPreview?.finishedAt || null)}`
                      : "查看当前批次 AI 文字版报告摘要"}
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>

            <div className="h-[calc(100svh-8.25rem)] overflow-y-auto px-4 pb-4">
              {reportLoading ? (
                <div className="rounded-lg border bg-muted/20 px-3 py-5 text-sm text-muted-foreground">
                  报告加载中...
                </div>
              ) : reportPreviewError ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-5 text-sm text-destructive">
                  {reportPreviewError}
                </div>
              ) : reportPreviewText ? (
                <div className="rounded-md border bg-muted/10 p-4">
                  <div className="prose prose-sm max-w-none text-foreground dark:prose-invert prose-headings:mt-0 prose-headings:mb-2 prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-1">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {reportPreviewText}
                    </ReactMarkdown>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed px-3 py-5 text-sm text-muted-foreground">
                  当前暂无可预览的报告摘要，请先完成 AI 处理。
                </div>
              )}
            </div>
          </SheetContent>
        </Sheet>

        <AlertDialog
          open={Boolean(runDeleteTarget)}
          onOpenChange={(open) => {
            if (!open && !deletingRunId) {
              setRunDeleteTarget(null);
            }
          }}
        >
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>确认删除批次？</AlertDialogTitle>
              <AlertDialogDescription>
                将删除批次“{runDeleteTarget?.runNo ?? "-"}”及其结果数据，操作不可恢复。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={Boolean(deletingRunId)}>取消</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={!runDeleteTarget || Boolean(deletingRunId)}
                onClick={() => void handleConfirmDeleteRun()}
              >
                {deletingRunId ? "删除中..." : "确认删除"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
