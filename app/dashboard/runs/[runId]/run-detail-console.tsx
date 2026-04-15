"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCalendar,
  IconCalendarOff,
  IconChartBar,
  IconChartLine,
  IconCheck,
  IconCopy,
  IconClock,
  IconCoin,
  IconCoins,
  IconCpu,
  IconDownload,
  IconEye,
  IconFileText,
  IconInfoCircle,
  IconLoader2,
  IconPlayerStop,
  IconRefresh,
  IconSparkles,
  IconTarget,
  IconTrendingUp,
  IconBulb,
  IconUser,
} from "@tabler/icons-react";
import ReactMarkdown from "react-markdown";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ChartConfig } from "@/components/ui/chart";
import {
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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

type RunDetail = {
  id: string;
  runNo: string;
  status: "PENDING" | "RUNNING" | "SUCCESS" | "FAILED";
  startedAt?: string | null;
  finishedAt?: string | null;
  errorMessage?: string | null;
  candidateCount?: number;
  task: {
    startDate: string;
    endDate: string;
    rule: {
      name: string;
      conditions: Array<{
        id: string;
        metricKey: string;
        operator: string;
        thresholdValue: string;
        logicGroup: "AND" | "OR";
      }>;
    };
  };
  _count: {
    results: number;
  };
};

type ResultItem = {
  id: string;
  counselorName?: string | null;
  student: {
    studentNo: string;
    name: string;
    collegeName: string;
    className: string;
    grade: string;
  };
  avgMonthlyTxnCount: string;
  avgDailyAmount: string;
};

type ResultsPayload = {
  items: ResultItem[];
  paging: {
    page: number;
    pageSize: number;
    total: number;
  };
};

type StudentTrendPayload = {
  student: {
    studentNo: string;
    name: string;
    collegeName: string;
    grade: string;
    className: string;
  };
  range: {
    startDate: string;
    endDate: string;
  };
  summary: {
    totalTxnCount: number;
    totalAmount: number;
  };
  daily: Array<{
    date: string;
    txnCount: number;
    totalAmount: number;
    transactions: Array<{
      txnTime: string;
      amount: number;
    }>;
  }>;
};

type StudentSummaryPayload = {
  summary: string | null;
  generatedAt: string | null;
  modelId: string | null;
  updatedAt?: string | null;
  source?: "cache" | "generated";
};

type RunAiReportPayload = {
  runId: string;
  runNo: string;
  taskName: string;
  taskStartDate: string;
  taskEndDate: string;
  status:
    | "NOT_STARTED"
    | "QUEUED"
    | "PROCESSING"
    | "SUCCESS"
    | "PARTIAL"
    | "FAILED"
    | "SKIPPED"
    | "CANCELED";
  phase:
    | "NOT_STARTED"
    | "QUEUED"
    | "STUDENT_SUMMARY"
    | "RUN_REPORT"
    | "COMPLETED"
    | "FAILED"
    | "SKIPPED"
    | "CANCELED";
  totalCandidates: number;
  processedCount: number;
  personalProgressDone: number;
  personalProgressTotal: number;
  summaryProgressDone: number;
  summaryProgressTotal: number;
  personalSuccessCount: number;
  personalFailureCount: number;
  summarySuccessCount: number;
  summaryFailureCount: number;
  successCount: number;
  failureCount: number;
  failedStudentNos: string[];
  studentModelId: string | null;
  summaryModelId: string | null;
  reportModelId: string | null;
  reportText: string | null;
  personalTokens: number;
  summaryTokens: number;
  personalDurationMs: number | null;
  summaryDurationMs: number | null;
  totalDurationMs: number | null;
  firstTaskAt?: string | null;
  lastTaskAt?: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  requestedBy: string | null;
  errorMessage: string | null;
};

const metricLabelMap: Record<string, string> = {
  avg_monthly_txn_count: "月均消费笔数",
  avg_daily_amount: "日均消费金额",
  total_txn_count: "总消费笔数",
  total_amount: "总消费金额",
  consume_days: "消费天数",
};
const logicLabelMap: Record<"AND" | "OR", string> = {
  AND: "且",
  OR: "或",
};

const runStatusLabelMap: Record<RunDetail["status"], string> = {
  SUCCESS: "成功",
  FAILED: "失败",
  RUNNING: "运行中",
  PENDING: "排队中",
};

const aiReportStatusLabelMap: Record<RunAiReportPayload["status"], string> = {
  NOT_STARTED: "未开始",
  QUEUED: "排队中",
  PROCESSING: "处理中",
  SUCCESS: "成功",
  PARTIAL: "部分成功",
  FAILED: "失败",
  SKIPPED: "已跳过",
  CANCELED: "已终止",
};

const trendChartConfig = {
  txnCount: {
    label: "交易次数",
    color: "var(--chart-1)",
  },
  totalAmount: {
    label: "交易金额",
    color: "var(--chart-2)",
  },
} satisfies ChartConfig;

function runStatusBadgeClass(status: RunDetail["status"]) {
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

function aiReportStatusBadgeClass(status: RunAiReportPayload["status"]) {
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

function displayDateOnly(value?: string | null) {
  const dateText = displayDate(value);
  if (dateText === "-") {
    return dateText;
  }
  return dateText.slice(0, 10);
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

function displayDurationMs(durationMs: number | null | undefined) {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs)) {
    return "-";
  }
  return formatDuration(Math.max(0, durationMs));
}

function durationMsBetween(startedAt?: string | null, finishedAt?: string | null) {
  if (!startedAt || !finishedAt) {
    return null;
  }

  const startTimestamp = Date.parse(startedAt);
  const endTimestamp = Date.parse(finishedAt);
  if (!Number.isFinite(startTimestamp) || !Number.isFinite(endTimestamp)) {
    return null;
  }

  return Math.max(0, endTimestamp - startTimestamp);
}

function toProgressPercent(done: number, total: number) {
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }
  const normalized = (done / total) * 100;
  return Math.max(0, Math.min(100, Number(normalized.toFixed(2))));
}

function parseDownloadFileName(contentDisposition: string | null) {
  if (!contentDisposition) return null;
  const utf8Name = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (utf8Name) {
    return decodeURIComponent(utf8Name);
  }
  const fallbackName = contentDisposition.match(/filename=\"?([^"]+)\"?/i)?.[1];
  return fallbackName || null;
}

function displayAmount(value: number) {
  if (!Number.isFinite(value)) {
    return "-";
  }
  return value.toFixed(2);
}

function normalizeSummaryErrorMessage(message: string) {
  if (
    /findUnique|statRunStudentSummary|llmModelConfig|请先配置 API 地址|请先配置 API Key|请先在模型配置中选择模型|无法解密/i.test(
      message
    )
  ) {
    return "当前系统并未配置有效的模型。";
  }
  return message;
}

function buildAiReportPreviewText(reportText: string | null | undefined) {
  if (!reportText) {
    return "";
  }

  const normalized = reportText.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return "";
  }

  // 优先截取“批次综合分析”之后的正文，避免名单段过长干扰预览。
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

function extractSummarySections(summaryText: string) {
  const normalized = summaryText.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return {
      overall: null as string | null,
      signals: null as string | null,
      raw: "",
    };
  }

  const headingPattern = /(?:^|\n)\s*(?:#{1,6}\s*)?(总体判断|关键信号)\s*[:：]?\s*/g;
  let overall: string | null = null;
  let signals: string | null = null;
  let activeSection: "overall" | "signals" | null = null;
  let contentStartIndex = 0;

  for (const match of normalized.matchAll(headingPattern)) {
    const sectionStartIndex = match.index ?? 0;
    if (activeSection) {
      const chunk = normalized.slice(contentStartIndex, sectionStartIndex).trim();
      if (activeSection === "overall") {
        overall = chunk || null;
      } else {
        signals = chunk || null;
      }
    }

    activeSection = match[1] === "总体判断" ? "overall" : "signals";
    contentStartIndex = sectionStartIndex + match[0].length;
  }

  if (activeSection) {
    const tailChunk = normalized.slice(contentStartIndex).trim();
    if (activeSection === "overall") {
      overall = tailChunk || null;
    } else {
      signals = tailChunk || null;
    }
  }

  return {
    overall,
    signals,
    raw: normalized,
  };
}

function TrendChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{
    dataKey?: string | number;
    value?: number | string;
    payload?: StudentTrendPayload["daily"][number];
  }>;
  label?: string | number;
}) {
  if (!active || !payload?.length) {
    return null;
  }

  const dayPayload = payload[0]?.payload;
  if (!dayPayload) {
    return null;
  }

  const txnCount = Number(dayPayload.txnCount);
  const totalAmount = Number(dayPayload.totalAmount);

  return (
    <div className="w-[300px] rounded-lg border border-border/50 bg-background p-2.5 text-xs shadow-xl">
      <div className="font-medium text-foreground">日期 {typeof label === "string" ? label : dayPayload.date}</div>
      <div className="mt-1 flex items-center justify-between gap-3">
        <span className="text-muted-foreground">交易次数</span>
        <span className="font-mono font-medium text-foreground">
          {Number.isFinite(txnCount) ? txnCount : dayPayload.txnCount} 笔
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-3">
        <span className="text-muted-foreground">交易金额</span>
        <span className="font-mono font-medium text-foreground">
          {displayAmount(Number.isFinite(totalAmount) ? totalAmount : dayPayload.totalAmount)} 元
        </span>
      </div>

      <div className="mt-2 border-t pt-2">
        <div className="mb-1 text-muted-foreground">当天刷卡明细</div>
        {dayPayload.transactions.length === 0 ? (
          <div className="text-muted-foreground">当日无消费记录</div>
        ) : (
          <div className="max-h-40 space-y-1 overflow-y-auto">
            {dayPayload.transactions.map((transaction, index) => (
              <div
                key={`${transaction.txnTime}-${index}`}
                className="flex items-center justify-between gap-3"
              >
                <span className="font-mono text-foreground">{transaction.txnTime}</span>
                <span className="font-mono text-foreground">{displayAmount(transaction.amount)} 元</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

type RunDetailConsoleProps = {
  runId: string;
  openReportPreviewOnLoad?: boolean;
};

type AiProcessingCardProps = {
  title: string;
  icon: ReactNode;
  current: number;
  total: number;
  model?: string | null;
  duration: string;
  tokenUsage: number;
  successCount?: number;
  failCount?: number;
  displayStatus?: "IDLE" | "PROCESSING" | "SUCCESS" | "PARTIAL" | "FAILED" | "CANCELED" | "SKIPPED";
  isProcessing?: boolean;
};

function AiProcessingCard({
  title,
  icon,
  current,
  total,
  model,
  duration,
  tokenUsage,
  successCount,
  failCount,
  displayStatus = "IDLE",
  isProcessing = false,
}: AiProcessingCardProps) {
  const progress = toProgressPercent(current, total);
  const resolvedStatus = isProcessing ? "PROCESSING" : displayStatus;
  const isSuccess = resolvedStatus === "SUCCESS";
  const isPartial = resolvedStatus === "PARTIAL";
  const isFailed = resolvedStatus === "FAILED";
  const isCanceled = resolvedStatus === "CANCELED";
  const isSkipped = resolvedStatus === "SKIPPED";

  return (
    <div className="relative overflow-hidden rounded-lg border bg-card p-4">
      {isProcessing ? (
        <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-muted">
          <div className="h-full w-full animate-pulse bg-primary/70" />
        </div>
      ) : null}

      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-lg ${
              isProcessing
                ? "bg-primary/10 text-primary"
                : isFailed
                  ? "bg-rose-500/10 text-rose-600 dark:text-rose-300"
                  : isCanceled
                    ? "bg-orange-500/10 text-orange-600 dark:text-orange-300"
                    : isSuccess || isPartial || isSkipped
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "bg-muted text-muted-foreground"
            }`}
          >
            {isProcessing ? <IconLoader2 className="h-4 w-4 animate-spin" /> : icon}
          </div>
          <span className="text-sm font-medium text-foreground">{title}</span>
        </div>

        {isSuccess || isSkipped ? (
          <Badge variant="outline" className="border-emerald-200 bg-emerald-500/10 text-emerald-600">
            <IconCheck className="mr-1 h-3 w-3" />
            {isSkipped ? "已跳过" : "完成"}
          </Badge>
        ) : isPartial ? (
          <Badge variant="outline" className="border-amber-200 bg-amber-500/10 text-amber-700">
            <IconAlertTriangle className="mr-1 h-3 w-3" />
            部分成功
          </Badge>
        ) : isFailed ? (
          <Badge variant="outline" className="border-rose-200 bg-rose-500/10 text-rose-600">
            <IconAlertTriangle className="mr-1 h-3 w-3" />
            失败
          </Badge>
        ) : isCanceled ? (
          <Badge variant="outline" className="border-orange-200 bg-orange-500/10 text-orange-700">
            <IconPlayerStop className="mr-1 h-3 w-3" />
            已终止
          </Badge>
        ) : isProcessing ? (
          <Badge variant="outline" className="border-primary/20 bg-primary/10 text-primary">
            处理中
          </Badge>
        ) : null}
      </div>

      <div className="mb-4 space-y-1.5">
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-muted-foreground">进度</span>
          <span className="font-mono font-medium text-foreground">
            {current}/{total}
          </span>
        </div>
        <Progress value={progress} className="gap-0 [&_[data-slot=progress-indicator]]:bg-primary" />
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        {typeof model !== "undefined" ? (
          <div className="col-span-2 flex items-start gap-2">
            <IconCpu className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="text-muted-foreground">模型</span>
            <span className="ml-auto max-w-[70%] break-all text-right font-mono leading-4 text-foreground">
              {model || "-"}
            </span>
          </div>
        ) : typeof successCount !== "undefined" && typeof failCount !== "undefined" ? (
          <div className="flex items-center gap-2">
            <IconCheck className="h-4 w-4 shrink-0 text-emerald-500" />
            <span className="text-muted-foreground">成功/失败</span>
            <span className="ml-auto font-mono text-foreground">
              <span className="text-emerald-600 dark:text-emerald-400">{successCount}</span>
              <span className="text-muted-foreground">/</span>
              <span className={failCount > 0 ? "text-rose-500" : "text-muted-foreground"}>
                {failCount}
              </span>
            </span>
          </div>
        ) : (
          <div />
        )}

        {typeof model !== "undefined" ? (
          <div className="col-span-2 grid grid-cols-2 gap-3">
            <div className="flex items-center gap-2">
              <IconClock className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="text-muted-foreground">耗时</span>
              <span className="ml-auto font-mono text-foreground">{duration}</span>
            </div>
            <div className="flex items-center gap-2">
              <IconCoins className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="text-muted-foreground">Token 消耗</span>
              <span className="ml-auto font-mono text-foreground">{tokenUsage.toLocaleString()}</span>
            </div>
          </div>
        ) : (
          <>
            <div className="col-span-2 grid grid-cols-2 gap-3">
              <div className="flex items-center gap-2">
                <IconClock className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="text-muted-foreground">耗时</span>
                <span className="ml-auto font-mono text-foreground">{duration}</span>
              </div>
              <div className="flex items-center gap-2">
                <IconCoins className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="text-muted-foreground">Token 消耗</span>
                <span className="ml-auto font-mono text-foreground">{tokenUsage.toLocaleString()}</span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function RunDetailConsole({ runId, openReportPreviewOnLoad = false }: RunDetailConsoleProps) {
  const viewer = useDashboardViewer();
  const appRole = useMemo(() => resolveEffectiveAppRole(viewer.roleCodes), [viewer.roleCodes]);
  const canWriteBusiness = canWriteBusinessByRole(appRole);
  const isCollegeRestricted = isCollegeRestrictedRole(appRole);
  const router = useRouter();
  const [loadingRun, setLoadingRun] = useState(false);
  const [activeRun, setActiveRun] = useState<RunDetail | null>(null);

  const [loadingResults, setLoadingResults] = useState(false);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [resultPaging, setResultPaging] = useState({
    page: 1,
    pageSize: 10,
    total: 0,
  });
  const [exporting, setExporting] = useState(false);
  const [trendStudent, setTrendStudent] = useState<ResultItem | null>(null);
  const [trendPayload, setTrendPayload] = useState<StudentTrendPayload | null>(null);
  const [loadingTrend, setLoadingTrend] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [summaryPayload, setSummaryPayload] = useState<StudentSummaryPayload | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [aiReportPayload, setAiReportPayload] = useState<RunAiReportPayload | null>(null);
  const [loadingAiReport, setLoadingAiReport] = useState(false);
  const [triggeringAiReport, setTriggeringAiReport] = useState(false);
  const [stoppingAiReportScope, setStoppingAiReportScope] = useState<"FULL" | "REPORT_ONLY" | null>(null);
  const [activeAiProcessingMode, setActiveAiProcessingMode] = useState<"FULL" | "REPORT_ONLY" | null>(
    null
  );
  const [awaitingAiBusyAfterTrigger, setAwaitingAiBusyAfterTrigger] = useState(false);
  const [downloadingAiReportWord, setDownloadingAiReportWord] = useState(false);
  const [aiReportPreviewOpen, setAiReportPreviewOpen] = useState(false);
  const [previewAutoOpened, setPreviewAutoOpened] = useState(false);
  const [amountChartMode, setAmountChartMode] = useState<"area" | "bar">("area");

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(resultPaging.total / resultPaging.pageSize)),
    [resultPaging.pageSize, resultPaging.total]
  );
  const trendStudentNo = trendStudent?.student.studentNo ?? "";

  const loadRun = useCallback(async () => {
    setLoadingRun(true);
    try {
      const payload = await requestJson<RunDetail>(`/api/stat/runs/${runId}`);
      setActiveRun(payload);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载批次详情失败");
    } finally {
      setLoadingRun(false);
    }
  }, [runId]);

  const runReasonText = useMemo(() => {
    if (!activeRun) {
      return "任务区间：-；命中条件：-";
    }

    const taskPeriodText = `${displayDateOnly(activeRun.task.startDate)} ~ ${displayDateOnly(activeRun.task.endDate)}`;
    const conditionText =
      activeRun.task.rule.conditions.length > 0
        ? activeRun.task.rule.conditions
            .map((condition, index) => {
              const logicText =
                index < activeRun.task.rule.conditions.length - 1
                  ? ` ${logicLabelMap[condition.logicGroup] || condition.logicGroup}`
                  : "";
              return `${metricLabelMap[condition.metricKey] || condition.metricKey} ${condition.operator} ${condition.thresholdValue}${logicText}`;
            })
            .join(" ")
        : "-";

    return `任务区间：${taskPeriodText}；命中条件：${conditionText}`;
  }, [activeRun]);

  const amountReference = useMemo(() => {
    if (!activeRun) {
      return null;
    }

    const amountCondition =
      activeRun.task.rule.conditions.find((condition) => condition.metricKey === "avg_daily_amount") ||
      activeRun.task.rule.conditions.find((condition) => condition.metricKey === "total_amount") ||
      null;

    if (!amountCondition) {
      return null;
    }

    const threshold = Number(amountCondition.thresholdValue);
    if (!Number.isFinite(threshold)) {
      return null;
    }

    return {
      metricKey: amountCondition.metricKey,
      value: threshold,
    };
  }, [activeRun]);

  const amountStats = useMemo(() => {
    if (!trendPayload) {
      return null;
    }

    const dayCount = Math.max(1, trendPayload.daily.length);
    const avgDailyAmount = trendPayload.summary.totalAmount / dayCount;

    let peakDay = trendPayload.daily[0] ?? null;
    let dailyMaxAmount = 0;
    for (const row of trendPayload.daily) {
      if (!peakDay || row.totalAmount > peakDay.totalAmount) {
        peakDay = row;
      }
      if (row.totalAmount > dailyMaxAmount) {
        dailyMaxAmount = row.totalAmount;
      }
    }

    const threshold = amountReference?.value ?? null;
    const overThresholdDays =
      threshold === null
        ? null
        : trendPayload.daily.filter((row) => row.totalAmount >= threshold).length;
    const chartTop = Number((Math.max(1, dailyMaxAmount, threshold ?? 0) * 1.08).toFixed(2));
    const totalDays = trendPayload.daily.length;
    const noConsumptionDays = trendPayload.daily.filter((row) => row.totalAmount <= 0).length;

    return {
      avgDailyAmount,
      peakDate: peakDay?.date ?? "-",
      peakAmount: peakDay?.totalAmount ?? 0,
      overThresholdDays,
      chartTop,
      totalDays,
      noConsumptionDays,
    };
  }, [amountReference, trendPayload]);

  const amountChartData = useMemo(() => {
    if (!trendPayload) {
      return [];
    }

    return trendPayload.daily.map((row) => ({
      ...row,
      totalAmountChart: row.totalAmount <= 0 ? null : row.totalAmount,
    }));
  }, [trendPayload]);

  const summarySections = useMemo(
    () => extractSummarySections(summaryPayload?.summary ?? ""),
    [summaryPayload?.summary]
  );
  const aiReportBusy =
    aiReportPayload?.status === "QUEUED" || aiReportPayload?.status === "PROCESSING";
  const aiReportPreviewText = useMemo(
    () => buildAiReportPreviewText(aiReportPayload?.reportText),
    [aiReportPayload?.reportText]
  );
  const hasAiSummaryReport =
    Boolean(aiReportPreviewText) &&
    (aiReportPayload?.status === "SUCCESS" || aiReportPayload?.status === "PARTIAL");
  const personalCurrent = aiReportPayload?.personalProgressDone ?? 0;
  const personalTotal = aiReportPayload?.personalProgressTotal ?? 0;
  const summaryCurrent = aiReportPayload?.summaryProgressDone ?? 0;
  const summaryTotal = aiReportPayload?.summaryProgressTotal ?? 0;
  const overviewCurrent = personalCurrent + summaryCurrent;
  const overviewTotal = personalTotal + summaryTotal;
  const overviewTokens = (aiReportPayload?.personalTokens ?? 0) + (aiReportPayload?.summaryTokens ?? 0);
  const personalProcessing = aiReportBusy && personalTotal > 0 && personalCurrent < personalTotal;
  const summaryProcessing =
    aiReportBusy &&
    summaryTotal > 0 &&
    personalCurrent >= personalTotal &&
    summaryCurrent < summaryTotal;
  const overviewProcessing = aiReportBusy && overviewTotal > 0 && overviewCurrent < overviewTotal;
  const personalDurationText = displayDurationMs(aiReportPayload?.personalDurationMs);
  const summaryDurationText = displayDurationMs(aiReportPayload?.summaryDurationMs);
  const overviewDurationText = displayDurationMs(aiReportPayload?.totalDurationMs);
  const statDurationMs = durationMsBetween(activeRun?.startedAt, activeRun?.finishedAt);
  const aiDurationMs = aiReportPayload?.totalDurationMs ?? null;
  const hasAiAnalysis =
    (aiReportPayload?.status ?? "NOT_STARTED") !== "NOT_STARTED" &&
    (aiReportPayload?.status ?? "NOT_STARTED") !== "SKIPPED";
  const executionDurationMs = hasAiAnalysis
    ? (statDurationMs === null && aiDurationMs === null
        ? null
        : (statDurationMs ?? 0) + (aiDurationMs ?? 0))
    : statDurationMs;
  const executionDurationLabel = hasAiAnalysis ? "总执行时间" : "执行时间";
  const executionDurationText = displayDurationMs(executionDurationMs);
  const isSummaryOnlyProcessing = aiReportBusy && activeAiProcessingMode === "REPORT_ONLY";
  const isFullProcessing = aiReportBusy && !isSummaryOnlyProcessing;
  const personalStatus: AiProcessingCardProps["displayStatus"] = personalProcessing
    ? "PROCESSING"
    : personalTotal <= 0
      ? "IDLE"
      : (aiReportPayload?.personalFailureCount ?? 0) > 0
        ? (aiReportPayload?.personalSuccessCount ?? 0) > 0
          ? "PARTIAL"
          : "FAILED"
        : personalCurrent >= personalTotal
          ? "SUCCESS"
          : "IDLE";
  const summaryStatus: AiProcessingCardProps["displayStatus"] = summaryProcessing
    ? "PROCESSING"
    : summaryTotal <= 0
      ? aiReportPayload?.status === "SKIPPED"
        ? "SKIPPED"
        : "IDLE"
      : (aiReportPayload?.summaryFailureCount ?? 0) > 0
        ? aiReportPayload?.status === "CANCELED"
          ? "CANCELED"
          : "FAILED"
        : (aiReportPayload?.summarySuccessCount ?? 0) > 0
          ? "SUCCESS"
          : "IDLE";
  const overviewStatus: AiProcessingCardProps["displayStatus"] = overviewProcessing
    ? "PROCESSING"
    : aiReportPayload?.status === "FAILED"
      ? "FAILED"
      : aiReportPayload?.status === "CANCELED"
        ? "CANCELED"
        : aiReportPayload?.status === "PARTIAL"
          ? "PARTIAL"
          : aiReportPayload?.status === "SUCCESS"
            ? "SUCCESS"
            : aiReportPayload?.status === "SKIPPED"
              ? "SKIPPED"
              : "IDLE";

  const loadResults = useCallback(
    async (page = 1) => {
      setLoadingResults(true);
      try {
        const search = new URLSearchParams({
          page: String(page),
          pageSize: "10",
          isCandidate: "true",
        });

        const payload = await requestJson<ResultsPayload>(
          `/api/stat/runs/${runId}/results?${search.toString()}`
        );
        setResults(payload.items);
        setResultPaging(payload.paging);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "加载结果失败");
      } finally {
        setLoadingResults(false);
      }
    },
    [runId]
  );

  const loadAiReport = useCallback(async () => {
    setLoadingAiReport(true);
    try {
      const payload = await requestJson<RunAiReportPayload>(`/api/stat/runs/${runId}/ai-report`);
      setAiReportPayload(payload);
      const isBusy = payload.status === "QUEUED" || payload.status === "PROCESSING";
      if (isBusy) {
        setAwaitingAiBusyAfterTrigger(false);
      } else if (!awaitingAiBusyAfterTrigger) {
        setActiveAiProcessingMode(null);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载 AI 处理结果失败");
    } finally {
      setLoadingAiReport(false);
    }
  }, [awaitingAiBusyAfterTrigger, runId]);

  useEffect(() => {
    void Promise.all([
      loadRun(),
      loadResults(1),
      loadAiReport(),
    ]);
  }, [loadAiReport, loadResults, loadRun]);

  useEffect(() => {
    if (!aiReportPayload || (aiReportPayload.status !== "QUEUED" && aiReportPayload.status !== "PROCESSING")) {
      return;
    }

    const timer = window.setInterval(() => {
      void loadAiReport();
    }, 3000);

    return () => {
      window.clearInterval(timer);
    };
  }, [aiReportPayload, loadAiReport]);

  useEffect(() => {
    if (!openReportPreviewOnLoad || previewAutoOpened || !aiReportPreviewText) {
      return;
    }
    setAiReportPreviewOpen(true);
    setPreviewAutoOpened(true);
  }, [openReportPreviewOnLoad, previewAutoOpened, aiReportPreviewText]);

  useEffect(() => {
    if (!trendStudentNo) {
      setTrendPayload(null);
      setTrendError(null);
      setLoadingTrend(false);
      return;
    }

    let cancelled = false;

    setLoadingTrend(true);
    setTrendError(null);
    setTrendPayload(null);

    void requestJson<StudentTrendPayload>(
      `/api/stat/runs/${runId}/students/${encodeURIComponent(trendStudentNo)}/trend`
    )
      .then((payload) => {
        if (cancelled) {
          return;
        }
        setTrendPayload(payload);
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setTrendError(error instanceof Error ? error.message : "加载学生曲线失败");
      })
      .finally(() => {
        if (cancelled) {
          return;
        }
        setLoadingTrend(false);
      });

    return () => {
      cancelled = true;
    };
  }, [runId, trendStudentNo]);

  useEffect(() => {
    if (!trendStudentNo) {
      setSummaryPayload(null);
      setSummaryError(null);
      setLoadingSummary(false);
      return;
    }

    let cancelled = false;

    setLoadingSummary(true);
    setSummaryError(null);
    setSummaryPayload(null);

    void requestJson<StudentSummaryPayload>(
      `/api/stat/runs/${runId}/students/${encodeURIComponent(trendStudentNo)}/summary`
    )
      .then((payload) => {
        if (cancelled) {
          return;
        }
        setSummaryPayload(payload);
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        const message =
          error instanceof Error
            ? normalizeSummaryErrorMessage(error.message)
            : "加载学生总结失败";
        setSummaryError(message);
      })
      .finally(() => {
        if (cancelled) {
          return;
        }
        setLoadingSummary(false);
      });

    return () => {
      cancelled = true;
    };
  }, [runId, trendStudentNo]);

  async function handleDirectExport() {
    if ((activeRun?.candidateCount ?? 0) <= 0) {
      toast.error("当前批次匹配学生为 0，无法导出名单");
      return;
    }

    setExporting(true);
    try {
      const response = await fetch(`/api/stat/runs/${runId}/candidate-export`, {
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
        `run-${activeRun?.runNo || runId}-candidate-list.csv`;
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
      setExporting(false);
    }
  }

  async function handleGenerateSummary(force = false) {
    if (!canWriteBusiness) {
      toast.error("当前角色为只读权限，无法生成学生总结");
      return;
    }
    if (!trendStudentNo) {
      return;
    }

    setGeneratingSummary(true);
    setSummaryError(null);

    try {
      const payload = await requestJson<StudentSummaryPayload>(
        `/api/stat/runs/${runId}/students/${encodeURIComponent(trendStudentNo)}/summary`,
        {
          method: "POST",
          body: JSON.stringify({
            force,
          }),
        }
      );
      setSummaryPayload(payload);
      toast.success(force ? "总结已重新生成" : "总结已生成");
    } catch (error) {
      const message =
        error instanceof Error
          ? normalizeSummaryErrorMessage(error.message)
          : "生成学生总结失败";
      setSummaryError(message);
      toast.error(message);
    } finally {
      setGeneratingSummary(false);
    }
  }

  async function handleTriggerAiReport(mode: "FULL" | "REPORT_ONLY") {
    if (!canWriteBusiness) {
      toast.error("当前角色为只读权限，无法触发 AI 处理");
      return;
    }
    const force = mode === "REPORT_ONLY" ? true : Boolean(aiReportPayload?.reportText);
    setTriggeringAiReport(true);
    try {
      await requestJson<{ accepted: boolean; status: string | null; reason: string | null }>(
        `/api/stat/runs/${runId}/ai-report`,
        {
          method: "POST",
          body: JSON.stringify({ force, mode }),
        }
      );
      toast.success(
        mode === "REPORT_ONLY"
          ? "仅总结报告已触发重新处理"
          : force
            ? "报告已触发重新处理"
            : "报告处理已触发"
      );
      setActiveAiProcessingMode(mode);
      setAwaitingAiBusyAfterTrigger(true);
      await loadAiReport();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "触发 AI 处理失败");
    } finally {
      setTriggeringAiReport(false);
    }
  }

  async function handleStopAiReport(scope: "FULL" | "REPORT_ONLY") {
    if (!canWriteBusiness) {
      toast.error("当前角色为只读权限，无法终止 AI 处理");
      return;
    }
    setStoppingAiReportScope(scope);
    try {
      const payload = await requestJson<{
        accepted: boolean;
        status: string | null;
        scope: "FULL" | "REPORT_ONLY";
        reason: string | null;
      }>(`/api/stat/runs/${runId}/ai-report`, {
        method: "PATCH",
        body: JSON.stringify({ scope }),
      });

      if (!payload.accepted) {
        toast.error("当前没有可终止的 AI 处理任务");
      } else {
        setActiveAiProcessingMode(scope);
        setAwaitingAiBusyAfterTrigger(false);
        toast.success(
          scope === "FULL"
            ? "已请求终止整体 AI 处理"
            : "已请求终止总结报告处理"
        );
      }
      await loadAiReport();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "终止 AI 处理失败");
    } finally {
      setStoppingAiReportScope(null);
    }
  }

  async function handleCopyAiReportText() {
    const reportText = aiReportPreviewText?.trim();
    if (!reportText) {
      toast.error("当前暂无可复制的总结报告");
      return;
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reportText);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = reportText;
        textarea.setAttribute("readonly", "true");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      toast.success("总结报告已复制");
    } catch {
      toast.error("复制失败，请手动复制");
    }
  }

  async function handleDownloadAiReportWord() {
    if (!hasAiSummaryReport) {
      toast.error("当前暂无可下载的总结报告");
      return;
    }
    setDownloadingAiReportWord(true);
    try {
      const response = await fetch(`/api/stat/runs/${runId}/ai-report/docx`, {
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
        `run-${activeRun?.runNo || runId}-ai-report.docx`;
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
      setDownloadingAiReportWord(false);
    }
  }

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto flex flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => router.push("/dashboard/runs")}
                >
                  <IconArrowLeft data-icon="inline-start" />
                  返回批次列表
                </Button>
                <span className="text-sm font-medium text-foreground">执行批次详情</span>
                <span className="max-w-[640px] truncate text-xs text-muted-foreground">
                  {runReasonText}
                </span>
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
                  onClick={() =>
                    void Promise.all([loadRun(), loadResults(resultPaging.page), loadAiReport()])
                  }
                  disabled={loadingRun || loadingResults || loadingAiReport}
                >
                  <IconRefresh data-icon="inline-start" />
                  刷新
                </Button>
                <span className="h-3.5 w-px bg-border/80" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-none"
                  onClick={() => void handleDirectExport()}
                  disabled={exporting || (activeRun?.candidateCount ?? 0) <= 0}
                >
                  <IconDownload data-icon="inline-start" />
                  {exporting ? "导出中..." : "导出候选名单"}
                </Button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3 2xl:grid-cols-6">
            <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/10">
                <IconTarget className="h-5 w-5 text-sky-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">批次号</p>
                <p className="text-sm font-medium text-foreground">{activeRun?.runNo || "-"}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/10">
                <IconInfoCircle className="h-5 w-5 text-violet-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">状态</p>
                <div className="mt-0.5">
                  {activeRun ? (
                    <Badge variant="outline" className={runStatusBadgeClass(activeRun.status)}>
                      {runStatusLabelMap[activeRun.status]}
                    </Badge>
                  ) : (
                    <span className="text-sm font-medium text-foreground">-</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10">
                <IconSparkles className="h-5 w-5 text-emerald-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">匹配学生数</p>
                <p className="text-sm font-medium text-foreground">{activeRun?.candidateCount ?? 0}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-500/10">
                <IconChartBar className="h-5 w-5 text-blue-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">参与计算学生数</p>
                <p className="text-sm font-medium text-foreground">
                  {activeRun ? activeRun._count.results : "-"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10">
                <IconCalendar className="h-5 w-5 text-amber-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">任务时间</p>
                <p className="text-[11px] leading-4 font-medium text-foreground whitespace-nowrap">
                  {displayDate(activeRun?.finishedAt)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-500/10">
                <IconRefresh className="h-5 w-5 text-cyan-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{executionDurationLabel}</p>
                <p className="text-[11px] leading-4 font-medium text-foreground whitespace-nowrap">
                  {executionDurationText}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-foreground">AI 处理结果</span>
                <Badge
                  variant="outline"
                  className={aiReportStatusBadgeClass(aiReportPayload?.status ?? "NOT_STARTED")}
                >
                  {aiReportStatusLabelMap[aiReportPayload?.status ?? "NOT_STARTED"]}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  首次任务时间：{displayDate(aiReportPayload?.firstTaskAt ?? aiReportPayload?.startedAt ?? null)}；最后任务时间：
                  {displayDate(aiReportPayload?.lastTaskAt ?? aiReportPayload?.finishedAt ?? null)}
                </span>
              </div>
              <div
                data-slot="button-group"
                className="inline-flex items-center overflow-hidden rounded-lg border border-border/70"
              >
                {canWriteBusiness ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={`rounded-none ${
                        isFullProcessing
                          ? "text-rose-600 hover:text-rose-600 dark:text-rose-300 dark:hover:text-rose-300"
                          : isSummaryOnlyProcessing
                            ? "text-muted-foreground"
                            : ""
                      }`}
                      onClick={() =>
                        isFullProcessing
                          ? void handleStopAiReport("FULL")
                          : void handleTriggerAiReport("FULL")
                      }
                      disabled={
                        triggeringAiReport ||
                        stoppingAiReportScope !== null ||
                        loadingAiReport ||
                        isSummaryOnlyProcessing ||
                        downloadingAiReportWord
                      }
                    >
                      {isFullProcessing ? (
                        <IconPlayerStop data-icon="inline-start" />
                      ) : (
                        <IconRefresh data-icon="inline-start" />
                      )}
                      {stoppingAiReportScope === "FULL"
                        ? "终止中..."
                        : triggeringAiReport
                          ? "触发中..."
                          : isFullProcessing
                            ? "中止整体处理"
                            : "开始处理报告"}
                    </Button>
                    <span className="h-3.5 w-px bg-border/80" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={`rounded-none ${
                        isSummaryOnlyProcessing
                          ? "text-rose-600 hover:text-rose-600 dark:text-rose-300 dark:hover:text-rose-300"
                          : ""
                      }`}
                      onClick={() =>
                        isSummaryOnlyProcessing
                          ? void handleStopAiReport("REPORT_ONLY")
                          : void handleTriggerAiReport("REPORT_ONLY")
                      }
                      disabled={
                        triggeringAiReport ||
                        stoppingAiReportScope !== null ||
                        loadingAiReport ||
                        isFullProcessing ||
                        downloadingAiReportWord ||
                        !aiReportPayload ||
                        aiReportPayload.status === "NOT_STARTED"
                      }
                    >
                      {isSummaryOnlyProcessing ? (
                        <IconPlayerStop data-icon="inline-start" />
                      ) : (
                        <IconRefresh data-icon="inline-start" />
                      )}
                      {stoppingAiReportScope === "REPORT_ONLY"
                        ? "终止中..."
                        : isSummaryOnlyProcessing
                          ? "终止处理总结报告"
                          : "仅重新处理总结报告"}
                    </Button>
                    {hasAiSummaryReport ? <span className="h-3.5 w-px bg-border/80" /> : null}
                  </>
                ) : null}
                {hasAiSummaryReport ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="rounded-none"
                      onClick={() => setAiReportPreviewOpen(true)}
                      disabled={
                        loadingAiReport ||
                        downloadingAiReportWord ||
                        stoppingAiReportScope !== null
                      }
                    >
                      <IconEye data-icon="inline-start" />
                      总结报告
                    </Button>
                    <span className="h-3.5 w-px bg-border/80" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="rounded-none"
                      onClick={() => void handleDownloadAiReportWord()}
                      disabled={loadingAiReport || aiReportBusy}
                    >
                      <IconDownload data-icon="inline-start" />
                      {downloadingAiReportWord ? "下载中..." : "下载Word"}
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 p-4 lg:grid-cols-3 sm:p-5">
            <AiProcessingCard
              title="个人报告"
              icon={<IconUser className="h-4 w-4" />}
              current={personalCurrent}
              total={personalTotal}
              model={aiReportPayload?.studentModelId || "-"}
              duration={personalDurationText}
              tokenUsage={aiReportPayload?.personalTokens ?? 0}
              displayStatus={personalStatus}
              isProcessing={personalProcessing}
            />
            <AiProcessingCard
              title="总结报告"
              icon={<IconFileText className="h-4 w-4" />}
              current={summaryCurrent}
              total={summaryTotal}
              model={aiReportPayload?.summaryModelId || aiReportPayload?.reportModelId || "-"}
              duration={summaryDurationText}
              tokenUsage={aiReportPayload?.summaryTokens ?? 0}
              displayStatus={summaryStatus}
              isProcessing={summaryProcessing}
            />
            <AiProcessingCard
              title="总览"
              icon={<IconChartBar className="h-4 w-4" />}
              current={overviewCurrent}
              total={overviewTotal}
              duration={overviewDurationText}
              tokenUsage={overviewTokens}
              successCount={aiReportPayload?.successCount ?? 0}
              failCount={aiReportPayload?.failureCount ?? 0}
              displayStatus={overviewStatus}
              isProcessing={overviewProcessing}
            />
          </div>
          {aiReportPayload?.errorMessage ? (
            <div className="border-t px-4 py-3 text-xs text-muted-foreground sm:px-5">
              <div className="text-rose-600 dark:text-rose-300">{aiReportPayload.errorMessage}</div>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <div className="text-sm font-medium text-foreground">匹配学生列表</div>
              <Badge variant="secondary" className="text-xs">
                共 {resultPaging.total} 条
              </Badge>
            </div>
          </div>

          <div className="space-y-3">
            <div className="overflow-x-auto">
              <table className="min-w-[1180px] w-full">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      学号
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      姓名
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      学院
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      班级
                    </th>
                    {!isCollegeRestricted ? (
                      <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        辅导员姓名
                      </th>
                    ) : null}
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      年级
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      月均笔数
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      日均金额
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {results.map((item) => (
                    <tr key={item.id} className="transition-colors hover:bg-muted/50">
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm font-mono text-foreground">
                        {item.student.studentNo}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm font-medium text-foreground">
                        {item.student.name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        {item.student.collegeName}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        {item.student.className}
                      </td>
                      {!isCollegeRestricted ? (
                        <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                          {item.counselorName || "-"}
                        </td>
                      ) : null}
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        {item.student.grade}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        {item.avgMonthlyTxnCount}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        {item.avgDailyAmount}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setTrendStudent(item)}
                        >
                          <IconEye data-icon="inline-start" />
                          查看详情
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {results.length === 0 ? (
                    <tr>
                      <td
                        className="px-4 py-16 text-center text-sm text-muted-foreground"
                        colSpan={isCollegeRestricted ? 8 : 9}
                      >
                        {loadingResults ? "加载结果中..." : "当前批次无候选学生"}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between px-4 pb-4 sm:px-5">
              <div className="text-xs text-muted-foreground">
                第 {resultPaging.page}/{totalPages} 页，共 {resultPaging.total} 条
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={resultPaging.page <= 1 || loadingResults}
                  onClick={() => void loadResults(resultPaging.page - 1)}
                >
                  上一页
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={resultPaging.page >= totalPages || loadingResults}
                  onClick={() => void loadResults(resultPaging.page + 1)}
                >
                  下一页
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Sheet open={aiReportPreviewOpen} onOpenChange={setAiReportPreviewOpen}>
        <SheetContent
          side="right"
          className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-3xl"
        >
          <SheetHeader className="gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
              <div>
                <SheetTitle>总结报告</SheetTitle>
                <SheetDescription>
                  {activeRun
                    ? `批次 ${activeRun.runNo} · ${displayDate(aiReportPayload?.finishedAt || aiReportPayload?.startedAt || null)}`
                    : "查看当前批次 AI 文字版报告摘要"}
                </SheetDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleCopyAiReportText()}
                disabled={!aiReportPreviewText}
              >
                <IconCopy data-icon="inline-start" />
                一键复制文字
              </Button>
            </div>
          </SheetHeader>
          <div className="h-[calc(100svh-8.25rem)] overflow-y-auto px-4 pb-4">
            {aiReportPreviewText ? (
              <div className="rounded-md border bg-muted/10 p-4">
                <div className="prose prose-sm max-w-none text-foreground dark:prose-invert prose-headings:mt-0 prose-headings:mb-2 prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-1">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {aiReportPreviewText}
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

      <Sheet
        open={Boolean(trendStudent)}
        onOpenChange={(open) => {
          if (!open) {
            setTrendStudent(null);
          }
        }}
      >
        <SheetContent
          side="right"
          className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-5xl"
        >
          <SheetHeader>
            <SheetTitle>学生消费详情</SheetTitle>
            <SheetDescription>
              {trendStudent
                ? `${trendStudent.student.name}（${trendStudent.student.studentNo}）`
                : "查看任务区间内的消费次数与金额趋势"}
            </SheetDescription>
          </SheetHeader>

          <div className="flex h-[calc(100svh-8.25rem)] flex-col gap-4 overflow-y-auto px-4 pb-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/10">
                  <IconCalendar className="h-5 w-5 text-sky-500" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">任务区间</p>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <p className="truncate text-sm font-medium text-foreground">
                          {trendPayload
                            ? `${trendPayload.range.startDate} ~ ${trendPayload.range.endDate}`
                            : "-"}
                        </p>
                      }
                    />
                    <TooltipContent align="start" side="top">
                      {trendPayload
                        ? `${trendPayload.range.startDate} ~ ${trendPayload.range.endDate}`
                        : "-"}
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-500/10">
                  <IconChartBar className="h-5 w-5 text-blue-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">任务区间天数</p>
                  <p className="text-sm font-medium text-foreground">{amountStats?.totalDays ?? "-"} 天</p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-500/10">
                  <IconAlertTriangle className="h-5 w-5 text-orange-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">超阈值天数</p>
                  <p className="text-sm font-medium text-foreground">
                    {amountStats?.overThresholdDays ?? "-"} 天
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-500/10">
                  <IconCalendarOff className="h-5 w-5 text-rose-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">无消费记录天数</p>
                  <p className="text-sm font-medium text-foreground">
                    {amountStats?.noConsumptionDays ?? "-"} 天
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10">
                  <IconCoin className="h-5 w-5 text-emerald-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">区间总金额</p>
                  <p className="text-sm font-medium text-foreground">
                    {trendPayload ? `${displayAmount(trendPayload.summary.totalAmount)} 元` : "-"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/10">
                  <IconTrendingUp className="h-5 w-5 text-violet-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">日均金额</p>
                  <p className="text-sm font-medium text-foreground">
                    {amountStats ? `${displayAmount(amountStats.avgDailyAmount)} 元` : "-"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-500/10">
                  <IconChartLine className="h-5 w-5 text-cyan-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">峰值日金额</p>
                  <p className="text-sm font-medium text-foreground">
                    {amountStats ? `${amountStats.peakDate} · ${displayAmount(amountStats.peakAmount)} 元` : "-"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10">
                  <IconTarget className="h-5 w-5 text-amber-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">金额阈值</p>
                  <p className="text-sm font-medium text-foreground">
                    {amountReference ? `${displayAmount(amountReference.value)} 元` : "未设置金额条件"}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-foreground">任务区间每日金额趋势</div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    金额为主指标，次数在提示中辅助展示。
                  </p>
                </div>
                <ToggleGroup
                  multiple={false}
                  value={amountChartMode ? [amountChartMode] : []}
                  onValueChange={(value) => {
                    const nextMode = value[0];
                    if (nextMode === "area" || nextMode === "bar") {
                      setAmountChartMode(nextMode);
                    }
                  }}
                  variant="outline"
                  size="sm"
                >
                  <ToggleGroupItem
                    value="area"
                    className="gap-1.5"
                  >
                    <IconChartLine className="h-3.5 w-3.5" />
                    趋势图
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="bar"
                    className="gap-1.5"
                  >
                    <IconChartBar className="h-3.5 w-3.5" />
                    柱状图
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              {loadingTrend ? (
                <div className="flex h-[272px] items-center justify-center text-sm text-muted-foreground">
                  曲线加载中...
                </div>
              ) : null}

              {!loadingTrend && trendError ? (
                <div className="flex h-[272px] items-center justify-center text-sm text-rose-500">
                  {trendError}
                </div>
              ) : null}

              {!loadingTrend && !trendError && trendPayload ? (
                <ChartContainer config={trendChartConfig} className="aspect-auto h-[258px] w-full">
                  {amountChartMode === "area" ? (
                    <AreaChart
                      accessibilityLayer
                      data={amountChartData}
                      margin={{ left: 10, right: 0, top: 8, bottom: 2 }}
                    >
                      <defs>
                        <linearGradient id="fill-amount" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--color-totalAmount)" stopOpacity={0.46} />
                          <stop offset="95%" stopColor="var(--color-totalAmount)" stopOpacity={0.08} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} strokeOpacity={0.3} />
                      <XAxis
                        dataKey="date"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={6}
                        minTickGap={30}
                        tickFormatter={(value: string) => value.slice(5)}
                      />
                      <YAxis
                        yAxisId="amount"
                        orientation="right"
                        tickLine={false}
                        axisLine={false}
                        width={42}
                      />
                      <ChartTooltip cursor={false} content={<TrendChartTooltip />} />
                      {amountReference ? (
                        <ReferenceArea
                          yAxisId="amount"
                          y1={amountReference.value}
                          y2={amountStats?.chartTop ?? amountReference.value}
                          fill="var(--chart-3)"
                          fillOpacity={0.08}
                          ifOverflow="extendDomain"
                        />
                      ) : null}
                      <Area
                        yAxisId="amount"
                        dataKey="totalAmountChart"
                        type="monotone"
                        connectNulls={false}
                        fill="url(#fill-amount)"
                        stroke="var(--color-totalAmount)"
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 3 }}
                      />
                      {amountReference ? (
                        <ReferenceLine
                          yAxisId="amount"
                          y={amountReference.value}
                          stroke="var(--chart-3)"
                          strokeDasharray="4 4"
                          strokeOpacity={0.75}
                          ifOverflow="extendDomain"
                          label={{
                            value: `金额阈值 ${displayAmount(amountReference.value)} 元`,
                            position: "insideTopRight",
                            fill: "hsl(var(--muted-foreground))",
                            fontSize: 11,
                          }}
                        />
                      ) : null}
                    </AreaChart>
                  ) : (
                    <BarChart
                      accessibilityLayer
                      data={amountChartData}
                      margin={{ left: 10, right: 0, top: 8, bottom: 2 }}
                    >
                      <CartesianGrid vertical={false} strokeOpacity={0.3} />
                      <XAxis
                        dataKey="date"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={6}
                        minTickGap={30}
                        tickFormatter={(value: string) => value.slice(5)}
                      />
                      <YAxis
                        yAxisId="amount"
                        orientation="right"
                        tickLine={false}
                        axisLine={false}
                        width={42}
                      />
                      <ChartTooltip cursor={false} content={<TrendChartTooltip />} />
                      {amountReference ? (
                        <ReferenceArea
                          yAxisId="amount"
                          y1={amountReference.value}
                          y2={amountStats?.chartTop ?? amountReference.value}
                          fill="var(--chart-3)"
                          fillOpacity={0.08}
                          ifOverflow="extendDomain"
                        />
                      ) : null}
                      <Bar
                        yAxisId="amount"
                        dataKey="totalAmountChart"
                        fill="var(--color-totalAmount)"
                        fillOpacity={0.46}
                        radius={[4, 4, 0, 0]}
                      />
                      {amountReference ? (
                        <ReferenceLine
                          yAxisId="amount"
                          y={amountReference.value}
                          stroke="var(--chart-3)"
                          strokeDasharray="4 4"
                          strokeOpacity={0.75}
                          ifOverflow="extendDomain"
                          label={{
                            value: `金额阈值 ${displayAmount(amountReference.value)} 元`,
                            position: "insideTopRight",
                            fill: "hsl(var(--muted-foreground))",
                            fontSize: 11,
                          }}
                        />
                      ) : null}
                    </BarChart>
                  )}
                </ChartContainer>
              ) : null}
            </div>

            <div className="rounded-xl border">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-purple-600">
                    <IconSparkles className="h-4 w-4 text-white" />
                  </div>
                  <span className="text-sm font-medium text-foreground">AI 总结学生消费</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Badge variant="secondary" className="font-normal">
                      {summaryPayload?.modelId || "-"}
                    </Badge>
                    <span>{displayDate(summaryPayload?.generatedAt || summaryPayload?.updatedAt || null)}</span>
                    {summaryPayload?.source === "cache" ? (
                      <Badge variant="outline" className="font-normal">
                        缓存
                      </Badge>
                    ) : null}
                  </div>
                  {canWriteBusiness ? (
                    <Button
                      type="button"
                      variant={summaryPayload?.summary ? "outline" : "default"}
                      size="sm"
                      onClick={() => void handleGenerateSummary(Boolean(summaryPayload?.summary))}
                      disabled={generatingSummary || loadingSummary}
                      className="h-7 gap-1.5 text-xs"
                    >
                      <IconRefresh
                        className={`h-3.5 w-3.5 ${generatingSummary ? "animate-spin" : ""}`}
                      />
                      {summaryPayload?.summary ? "重新生成" : "生成总结"}
                    </Button>
                  ) : (
                    <Badge variant="outline" className="font-normal">
                      只读
                    </Badge>
                  )}
                </div>
              </div>

              <div className="p-4">
                {loadingSummary ? (
                  <div className="rounded-lg border border-dashed px-3 py-5 text-sm text-muted-foreground">
                    正在加载总结缓存...
                  </div>
                ) : null}

                {!loadingSummary && summaryError ? (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    {summaryError}
                  </div>
                ) : null}

                {!loadingSummary && !summaryError && summaryPayload?.summary ? (
                  <div className="space-y-3">
                    {summarySections.overall ? (
                      <div className="rounded-lg bg-emerald-50 p-4 dark:bg-emerald-500/10">
                        <div className="mb-2 flex items-center gap-2">
                          <IconInfoCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />
                          <span className="text-sm font-medium text-emerald-700 dark:text-emerald-200">
                            总体判断
                          </span>
                        </div>
                        <div className="prose prose-sm max-w-none prose-p:my-2 text-emerald-900 dark:prose-invert dark:text-emerald-100">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {summarySections.overall}
                          </ReactMarkdown>
                        </div>
                      </div>
                    ) : null}

                    {summarySections.signals ? (
                      <div className="rounded-lg bg-muted/50 p-4">
                        <div className="mb-2 flex items-center gap-2">
                          <IconBulb className="h-4 w-4 text-amber-500" />
                          <span className="text-sm font-medium text-foreground">
                            关键信号
                          </span>
                        </div>
                        <div className="prose prose-sm max-w-none text-foreground dark:prose-invert prose-ul:my-2 prose-ol:my-2 prose-li:my-1">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {summarySections.signals}
                          </ReactMarkdown>
                        </div>
                      </div>
                    ) : null}

                    {!summarySections.overall && !summarySections.signals ? (
                      <div className="rounded-lg border px-3 py-3">
                        <div className="prose prose-sm max-w-none text-foreground dark:prose-invert prose-headings:mt-0 prose-headings:mb-2 prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-1">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {summarySections.raw}
                          </ReactMarkdown>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {!loadingSummary && !summaryError && !summaryPayload?.summary ? (
                  <div className="rounded-lg border border-dashed px-3 py-5 text-sm text-muted-foreground">
                    {canWriteBusiness
                      ? "当前暂无总结，可点击“生成总结”触发。"
                      : "当前暂无总结，学院管理员仅支持查看已生成内容。"}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
