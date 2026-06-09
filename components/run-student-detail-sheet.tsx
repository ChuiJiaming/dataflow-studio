"use client";

import { useEffect, useMemo, useState } from "react";
import {
  IconAlertTriangle,
  IconBulb,
  IconCalendar,
  IconCalendarOff,
  IconChartBar,
  IconChartLine,
  IconCoin,
  IconInfoCircle,
  IconRefresh,
  IconSparkles,
  IconTarget,
  IconTrendingUp,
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
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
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

type RunDetailForThreshold = {
  task: {
    rule: {
      conditions: Array<{
        metricKey: string;
        thresholdValue: string;
      }>;
    };
  };
};

type RunStudentDetailSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  runId: string | null;
  student: {
    studentNo: string;
    name: string;
  } | null;
  canWriteBusiness: boolean;
  amountThreshold?: number | null;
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
                <span className="font-mono text-foreground">
                  {displayAmount(transaction.amount)} 元
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function RunStudentDetailSheet({
  open,
  onOpenChange,
  runId,
  student,
  canWriteBusiness,
  amountThreshold: amountThresholdFromProps,
}: RunStudentDetailSheetProps) {
  const [trendPayload, setTrendPayload] = useState<StudentTrendPayload | null>(null);
  const [loadingTrend, setLoadingTrend] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [summaryPayload, setSummaryPayload] = useState<StudentSummaryPayload | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [amountChartMode, setAmountChartMode] = useState<"area" | "bar">("area");
  const [detectedAmountThreshold, setDetectedAmountThreshold] = useState<number | null>(null);

  const studentNo = student?.studentNo ?? "";
  const amountThreshold = amountThresholdFromProps ?? detectedAmountThreshold;

  useEffect(() => {
    if (!open || !runId || amountThresholdFromProps !== undefined) {
      return;
    }

    let cancelled = false;
    void requestJson<RunDetailForThreshold>(`/api/stat/runs/${runId}`)
      .then((payload) => {
        if (cancelled) {
          return;
        }
        const amountCondition =
          payload.task.rule.conditions.find((condition) => condition.metricKey === "avg_daily_amount") ??
          payload.task.rule.conditions.find((condition) => condition.metricKey === "total_amount") ??
          null;
        const threshold = amountCondition ? Number(amountCondition.thresholdValue) : NaN;
        setDetectedAmountThreshold(Number.isFinite(threshold) ? threshold : null);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setDetectedAmountThreshold(null);
      });

    return () => {
      cancelled = true;
    };
  }, [amountThresholdFromProps, open, runId]);

  useEffect(() => {
    if (!open || !runId || !studentNo) {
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
      `/api/stat/runs/${runId}/students/${encodeURIComponent(studentNo)}/trend`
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
  }, [open, runId, studentNo]);

  useEffect(() => {
    if (!open || !runId || !studentNo) {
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
      `/api/stat/runs/${runId}/students/${encodeURIComponent(studentNo)}/summary`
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
          error instanceof Error ? normalizeSummaryErrorMessage(error.message) : "加载学生总结失败";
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
  }, [open, runId, studentNo]);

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

    const threshold = amountThreshold ?? null;
    const overThresholdDays =
      threshold === null ? null : trendPayload.daily.filter((row) => row.totalAmount >= threshold).length;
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
  }, [amountThreshold, trendPayload]);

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

  async function handleGenerateSummary(force = false) {
    if (!canWriteBusiness || !runId || !studentNo) {
      toast.error("当前角色为只读权限，无法生成学生总结");
      return;
    }

    setGeneratingSummary(true);
    setSummaryError(null);

    try {
      const payload = await requestJson<StudentSummaryPayload>(
        `/api/stat/runs/${runId}/students/${encodeURIComponent(studentNo)}/summary`,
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
        error instanceof Error ? normalizeSummaryErrorMessage(error.message) : "生成学生总结失败";
      setSummaryError(message);
      toast.error(message);
    } finally {
      setGeneratingSummary(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-5xl"
      >
        <SheetHeader>
          <SheetTitle>学生消费详情</SheetTitle>
          <SheetDescription>
            {student ? `${student.name}（${student.studentNo}）` : "查看任务区间内的消费次数与金额趋势"}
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
                  {amountThreshold !== null && amountThreshold !== undefined
                    ? `${displayAmount(amountThreshold)} 元`
                    : "未设置金额条件"}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-foreground">任务区间每日金额趋势</div>
                <p className="mt-1 text-xs text-muted-foreground">金额为主指标，次数在提示中辅助展示。</p>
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
                <ToggleGroupItem value="area" className="gap-1.5">
                  <IconChartLine className="h-3.5 w-3.5" />
                  趋势图
                </ToggleGroupItem>
                <ToggleGroupItem value="bar" className="gap-1.5">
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
                  <AreaChart accessibilityLayer data={amountChartData} margin={{ left: 10, right: 0, top: 8, bottom: 2 }}>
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
                    <YAxis yAxisId="amount" orientation="right" tickLine={false} axisLine={false} width={42} />
                    <ChartTooltip cursor={false} content={<TrendChartTooltip />} />
                    {amountThreshold !== null && amountThreshold !== undefined ? (
                      <ReferenceArea
                        yAxisId="amount"
                        y1={amountThreshold}
                        y2={amountStats?.chartTop ?? amountThreshold}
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
                    {amountThreshold !== null && amountThreshold !== undefined ? (
                      <ReferenceLine
                        yAxisId="amount"
                        y={amountThreshold}
                        stroke="var(--chart-3)"
                        strokeDasharray="4 4"
                        strokeOpacity={0.75}
                        ifOverflow="extendDomain"
                        label={{
                          value: `金额阈值 ${displayAmount(amountThreshold)} 元`,
                          position: "insideTopRight",
                          fill: "hsl(var(--muted-foreground))",
                          fontSize: 11,
                        }}
                      />
                    ) : null}
                  </AreaChart>
                ) : (
                  <BarChart accessibilityLayer data={amountChartData} margin={{ left: 10, right: 0, top: 8, bottom: 2 }}>
                    <CartesianGrid vertical={false} strokeOpacity={0.3} />
                    <XAxis
                      dataKey="date"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={6}
                      minTickGap={30}
                      tickFormatter={(value: string) => value.slice(5)}
                    />
                    <YAxis yAxisId="amount" orientation="right" tickLine={false} axisLine={false} width={42} />
                    <ChartTooltip cursor={false} content={<TrendChartTooltip />} />
                    {amountThreshold !== null && amountThreshold !== undefined ? (
                      <ReferenceArea
                        yAxisId="amount"
                        y1={amountThreshold}
                        y2={amountStats?.chartTop ?? amountThreshold}
                        fill="var(--chart-3)"
                        fillOpacity={0.08}
                        ifOverflow="extendDomain"
                      />
                    ) : null}
                    <Bar yAxisId="amount" dataKey="totalAmountChart" fill="var(--color-totalAmount)" fillOpacity={0.46} radius={[4, 4, 0, 0]} />
                    {amountThreshold !== null && amountThreshold !== undefined ? (
                      <ReferenceLine
                        yAxisId="amount"
                        y={amountThreshold}
                        stroke="var(--chart-3)"
                        strokeDasharray="4 4"
                        strokeOpacity={0.75}
                        ifOverflow="extendDomain"
                        label={{
                          value: `金额阈值 ${displayAmount(amountThreshold)} 元`,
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
                    <IconRefresh className={`h-3.5 w-3.5 ${generatingSummary ? "animate-spin" : ""}`} />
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
                        <span className="text-sm font-medium text-emerald-700 dark:text-emerald-200">总体判断</span>
                      </div>
                      <div className="prose prose-sm max-w-none prose-p:my-2 text-emerald-900 dark:prose-invert dark:text-emerald-100">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{summarySections.overall}</ReactMarkdown>
                      </div>
                    </div>
                  ) : null}

                  {summarySections.signals ? (
                    <div className="rounded-lg bg-muted/50 p-4">
                      <div className="mb-2 flex items-center gap-2">
                        <IconBulb className="h-4 w-4 text-amber-500" />
                        <span className="text-sm font-medium text-foreground">关键信号</span>
                      </div>
                      <div className="prose prose-sm max-w-none text-foreground dark:prose-invert prose-ul:my-2 prose-ol:my-2 prose-li:my-1">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{summarySections.signals}</ReactMarkdown>
                      </div>
                    </div>
                  ) : null}

                  {!summarySections.overall && !summarySections.signals ? (
                    <div className="rounded-lg border px-3 py-3">
                      <div className="prose prose-sm max-w-none text-foreground dark:prose-invert prose-headings:mt-0 prose-headings:mb-2 prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-1">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{summarySections.raw}</ReactMarkdown>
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
  );
}
