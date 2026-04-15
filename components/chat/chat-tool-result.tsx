"use client";

import {
  BarChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  IconAlertCircle,
  IconBuilding,
  IconChartBar,
  IconChartLine,
  IconDownload,
  IconListDetails,
  IconUser,
  IconUsersGroup,
} from "@tabler/icons-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolNote,
} from "@/components/ai-elements/tool";
import type {
  CounselorClassLoadTopCardData,
  CounselorCollegeDistributionCardData,
  CounselorOverviewCardData,
  CounselorStudentLoadTopCardData,
  DownloadActionsCardData,
  RunCandidateStructureCardData,
  RunSummaryCardData,
  TransactionsDataRangeCardData,
  StudentConsumptionRangeCardData,
  StudentNonCandidateExplainCardData,
  StudentLookupCardData,
  StudentTrendChartCardData,
  StudentsCollegeQueryCardData,
  TransactionsMonthlyTrendCardData,
  ViewerProfileCardData,
  StudentsCollegeDistributionCardData,
  StudentsGradeDistributionCardData,
  StudentsGradeQueryCardData,
  StudentsOverviewCardData,
} from "@/lib/chat-tools";

type ToolInvocationPart = {
  type: string;
  state:
    | "input-streaming"
    | "input-available"
    | "output-available"
    | "output-error"
    | "output-denied";
  output?: unknown;
  errorText?: string;
};

function formatAmount(value: number) {
  return `${value.toFixed(2)} 元`;
}

function openLink(href: string) {
  if (!href || href === "#") {
    return;
  }

  if (href.startsWith("http")) {
    window.open(href, "_blank", "noopener,noreferrer");
    return;
  }

  window.location.assign(href);
}

function sendChatPrompt(prompt: string) {
  const normalized = prompt.trim();
  if (!normalized) {
    return;
  }
  window.dispatchEvent(
    new CustomEvent("chat-widget:prompt", {
      detail: {
        prompt: normalized,
      },
    })
  );
}

function isRunSummaryCardData(value: unknown): value is RunSummaryCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "run-summary-card"
  );
}

function isRunCandidateStructureCardData(value: unknown): value is RunCandidateStructureCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "run-candidate-structure-card"
  );
}

function isCounselorOverviewCardData(value: unknown): value is CounselorOverviewCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "counselor-overview-card"
  );
}

function isCounselorClassLoadTopCardData(value: unknown): value is CounselorClassLoadTopCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "counselor-class-load-top-card"
  );
}

function isCounselorStudentLoadTopCardData(value: unknown): value is CounselorStudentLoadTopCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "counselor-student-load-top-card"
  );
}

function isCounselorCollegeDistributionCardData(
  value: unknown
): value is CounselorCollegeDistributionCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "counselor-college-distribution-card"
  );
}

function isTransactionsMonthlyTrendCardData(value: unknown): value is TransactionsMonthlyTrendCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "transactions-monthly-trend-card"
  );
}

function isTransactionsDataRangeCardData(value: unknown): value is TransactionsDataRangeCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "transactions-data-range-card"
  );
}

function isDownloadActionsCardData(value: unknown): value is DownloadActionsCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "download-actions-card"
  );
}

function isStudentTrendCardData(value: unknown): value is StudentTrendChartCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "student-trend-chart-card"
  );
}

function isStudentsOverviewCardData(value: unknown): value is StudentsOverviewCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "students-overview-card"
  );
}

function isStudentsCollegeDistributionCardData(
  value: unknown
): value is StudentsCollegeDistributionCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "students-college-distribution-card"
  );
}

function isStudentsGradeQueryCardData(value: unknown): value is StudentsGradeQueryCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "students-grade-query-card"
  );
}

function isStudentsGradeDistributionCardData(
  value: unknown
): value is StudentsGradeDistributionCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "students-grade-distribution-card"
  );
}

function isStudentsCollegeQueryCardData(value: unknown): value is StudentsCollegeQueryCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "students-college-query-card"
  );
}

function isStudentLookupCardData(value: unknown): value is StudentLookupCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "student-lookup-card"
  );
}

function isStudentConsumptionRangeCardData(
  value: unknown
): value is StudentConsumptionRangeCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "student-consumption-range-card"
  );
}

function isStudentNonCandidateExplainCardData(
  value: unknown
): value is StudentNonCandidateExplainCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "student-non-candidate-explain-card"
  );
}

function isViewerProfileCardData(value: unknown): value is ViewerProfileCardData {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { cardType?: unknown }).cardType === "viewer-profile-card"
  );
}

function metricItem(label: string, value: string | number) {
  return (
    <div key={label} className="rounded-md border bg-background px-2 py-1.5">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="font-mono text-xs text-foreground">{value}</div>
    </div>
  );
}

function renderRunSummaryFallback(output: RunSummaryCardData) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Badge variant={output.candidate.available ? "outline" : "secondary"} className="text-[11px]">
          名单：{output.candidate.available ? "可下载" : "不可下载"}
        </Badge>
        <Badge variant={output.report.available ? "outline" : "secondary"} className="text-[11px]">
          报告：{output.report.available ? "可下载" : "不可下载"}
        </Badge>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {metricItem("统计状态", output.statStatus)}
        {metricItem("AI 状态", output.aiStatus)}
        {metricItem("匹配学生", output.candidateCount)}
        {metricItem(
          "总耗时",
          output.totalDurationSeconds === null ? "-" : `${output.totalDurationSeconds} 秒`
        )}
      </div>
      <div
        data-slot="button-group"
        className="inline-flex items-center overflow-hidden rounded-md border border-border/70"
      >
        <Button
          type="button"
          variant={output.candidate.available ? "default" : "ghost"}
          size="sm"
          className="rounded-none"
          disabled={!output.candidate.available || !output.candidate.url}
          onClick={() => openLink(output.candidate.url ?? "#")}
        >
          下载资助认定名单
        </Button>
        <span className="h-3.5 w-px bg-border/80" />
        <Button
          type="button"
          variant={output.report.available ? "outline" : "ghost"}
          size="sm"
          className="rounded-none"
          disabled={!output.report.available || !output.report.url}
          onClick={() => openLink(output.report.url ?? "#")}
        >
          下载详细分析报告
        </Button>
        <span className="h-3.5 w-px bg-border/80" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="rounded-none"
          onClick={() => sendChatPrompt("查询某同学的学生详情")}
        >
          查询学生详情
        </Button>
      </div>
      {!output.candidate.available && output.candidate.reason ? (
        <ToolNote>{output.candidate.reason}</ToolNote>
      ) : null}
      {!output.report.available && output.report.reason ? (
        <ToolNote>{output.report.reason}</ToolNote>
      ) : null}
    </div>
  );
}

function renderRunCandidateStructureCard(output: RunCandidateStructureCardData) {
  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconChartBar className="size-4" />}
        title={`批次 #${output.runNo} 匹配结构`}
        description={`${output.taskName} · 匹配学生 ${output.candidateCount} 人`}
        state="success"
      />
      <ToolContent>
        {output.candidateCount === 0 ? (
          <ToolNote>该批次当前没有匹配学生，暂无法展示结构分布。</ToolNote>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              <div className="text-xs font-medium text-foreground">按年级分布</div>
              {output.gradeDistribution.map((item) => (
                <div key={`${item.grade}-${item.count}`} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-foreground">{item.grade}级</span>
                    <span className="font-mono text-muted-foreground">
                      {item.count} 人 · {item.ratio.toFixed(2)}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary/70"
                      style={{ width: `${Math.max(0, Math.min(100, item.ratio))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <div className="text-xs font-medium text-foreground">按学院分布（Top）</div>
              {output.collegeDistribution.map((item) => (
                <div key={`${item.collegeName}-${item.count}`} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-foreground">{item.collegeName}</span>
                    <span className="font-mono text-muted-foreground">
                      {item.count} 人 · {item.ratio.toFixed(2)}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary/70"
                      style={{ width: `${Math.max(0, Math.min(100, item.ratio))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderCounselorOverviewCard(output: CounselorOverviewCardData) {
  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconUsersGroup className="size-4" />}
        title="辅导员带班总览"
        description="辅导员与带班规模概览"
        state="success"
      />
      <ToolContent>
        <div className="grid gap-2 sm:grid-cols-4">
          {metricItem("辅导员总数", output.summary.totalCounselors)}
          {metricItem("班级总数", output.summary.totalClasses)}
          {metricItem("有效关系数", output.summary.totalRelations)}
          {metricItem("有效辅导员", output.summary.activeCounselors)}
        </div>
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderCounselorClassLoadTopCard(output: CounselorClassLoadTopCardData) {
  const maxStudentCount = Math.max(1, ...output.items.map((item) => item.studentCount));

  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconChartBar className="size-4" />}
        title="带学生数最多辅导员 Top 榜"
        description={`有效辅导员 ${output.totalCounselors} 人（仅统计有效状态）`}
        state="success"
      />
      <ToolContent>
        {output.items.length === 0 ? (
          <ToolNote>当前没有可统计的辅导员带班数据。</ToolNote>
        ) : (
          <div className="space-y-2">
            {output.items.map((item) => (
              <div key={`${item.counselorNo}-${item.rank}`} className="rounded-md border bg-background px-2.5 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono text-muted-foreground">#{item.rank}</span>
                    <span className="ml-2 font-medium text-foreground">{item.counselorName}</span>
                    <span className="ml-2 text-muted-foreground">({item.counselorNo})</span>
                  </div>
                  <span className="font-mono text-foreground">
                    {item.classCount} 班 · {item.studentCount} 人
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary/70"
                    style={{
                      width: `${Math.max(0, Math.min(100, (item.studentCount / maxStudentCount) * 100))}%`,
                    }}
                  />
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  活跃带班 {item.activeClassCount} 班
                </div>
              </div>
            ))}
          </div>
        )}
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderCounselorStudentLoadTopCard(output: CounselorStudentLoadTopCardData) {
  const maxStudentCount = Math.max(1, ...output.items.map((item) => item.studentCount));

  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconUsersGroup className="size-4" />}
        title="带学生人数最多辅导员 Top 榜"
        description={`有效辅导员 ${output.totalCounselors} 人（仅统计有效状态）`}
        state="success"
      />
      <ToolContent>
        {output.items.length === 0 ? (
          <ToolNote>当前没有可统计的辅导员带班数据。</ToolNote>
        ) : (
          <div className="space-y-2">
            {output.items.map((item) => (
              <div key={`${item.counselorNo}-${item.rank}`} className="rounded-md border bg-background px-2.5 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono text-muted-foreground">#{item.rank}</span>
                    <span className="ml-2 font-medium text-foreground">{item.counselorName}</span>
                    <span className="ml-2 text-muted-foreground">({item.counselorNo})</span>
                  </div>
                  <span className="font-mono text-foreground">
                    {item.studentCount} 人 · {item.classCount} 班
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary/70"
                    style={{
                      width: `${Math.max(0, Math.min(100, (item.studentCount / maxStudentCount) * 100))}%`,
                    }}
                  />
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  活跃带班 {item.activeClassCount} 班
                </div>
              </div>
            ))}
          </div>
        )}
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderCounselorCollegeDistributionCard(output: CounselorCollegeDistributionCardData) {
  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconBuilding className="size-4" />}
        title="学院辅导员比例分布"
        description={`总辅导员 ${output.totalCounselors} 人`}
        state="success"
      />
      <ToolContent>
        <div className="grid gap-2 sm:grid-cols-3">
          {metricItem("已映射辅导员", output.mappedCounselors)}
          {metricItem("未映射辅导员", output.unmappedCounselors)}
          {metricItem("展示学院数", output.items.length)}
        </div>
        {output.items.length === 0 ? (
          <ToolNote>当前无可用学院映射数据，暂无法展示比例分布。</ToolNote>
        ) : (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={output.items} layout="vertical" margin={{ left: 8, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="collegeName"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11 }}
                  width={120}
                />
                <Tooltip formatter={(value: number, name: string) => [name === "ratio" ? `${value}%` : `${value} 人`, name === "ratio" ? "占比" : "辅导员数"]} />
                <Bar dataKey="counselorCount" fill="var(--color-chart-2, #60a5fa)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderTransactionsMonthlyTrendCard(output: TransactionsMonthlyTrendCardData) {
  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconChartLine className="size-4" />}
        title="全校月度交易趋势"
        description={`原始数据区间 ${output.dataRange.startDate ?? "-"} ~ ${output.dataRange.endDate ?? "-"}`}
        state="success"
      />
      <ToolContent>
        <div className="grid gap-2 sm:grid-cols-5">
          {metricItem("覆盖月份", `${output.summary.monthCount}`)}
          {metricItem("总交易笔数", `${output.summary.totalTxnCount}`)}
          {metricItem("总交易金额", formatAmount(output.summary.totalAmount))}
          {metricItem("月均金额", formatAmount(output.summary.avgMonthlyAmount))}
          {metricItem(
            "峰值月份",
            output.summary.peakMonth
              ? `${output.summary.peakMonth} · ${formatAmount(output.summary.peakMonthAmount)}`
              : "-"
          )}
        </div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={output.monthly}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <YAxis yAxisId="amount" axisLine={false} tickLine={false} width={46} tick={{ fontSize: 11 }} />
              <YAxis
                yAxisId="count"
                orientation="right"
                axisLine={false}
                tickLine={false}
                width={52}
                tick={{ fontSize: 11 }}
              />
              <Tooltip
                formatter={(value: number, name: string) =>
                  name === "totalAmount" ? [formatAmount(value), "金额"] : [`${value} 笔`, "笔数"]
                }
              />
              <Bar
                yAxisId="amount"
                dataKey="totalAmount"
                name="totalAmount"
                fill="var(--color-chart-4, #2dd4bf)"
                radius={[3, 3, 0, 0]}
                maxBarSize={20}
              />
              <Line
                yAxisId="count"
                type="monotone"
                dataKey="txnCount"
                name="txnCount"
                stroke="var(--color-chart-1, #0ea5e9)"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderTransactionsDataRangeCard(output: TransactionsDataRangeCardData) {
  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconChartBar className="size-4" />}
        title="原始数据区间"
        description={`${output.dataRange.startDate ?? "-"} ~ ${output.dataRange.endDate ?? "-"}`}
        state="success"
      />
      <ToolContent>
        <div className="grid gap-2 sm:grid-cols-3">
          {metricItem("数据起始日", output.dataRange.startDate ?? "-")}
          {metricItem("数据截止日", output.dataRange.endDate ?? "-")}
          {metricItem("有效交易总数", output.summary.totalTxnCount)}
          {metricItem("累计交易金额", formatAmount(output.summary.totalAmount))}
          {metricItem("当前可用截止日", output.summary.cutoffDate ?? "-")}
        </div>
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderDownloadActionsFallback(output: DownloadActionsCardData) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Badge variant={output.candidate.available ? "outline" : "secondary"} className="text-[11px]">
          候选名单：{output.candidate.available ? "可下载" : "不可下载"}
        </Badge>
        <Badge variant={output.report.available ? "outline" : "secondary"} className="text-[11px]">
          总结报告：{output.report.available ? "可下载" : "不可下载"}
        </Badge>
      </div>
      <div
        data-slot="button-group"
        className="inline-flex items-center overflow-hidden rounded-md border border-border/70"
      >
        <Button
          type="button"
          variant={output.candidate.available ? "default" : "ghost"}
          size="sm"
          className="rounded-none"
          disabled={!output.candidate.available || !output.candidate.url}
          onClick={() => openLink(output.candidate.url ?? "#")}
        >
          下载候选名单 CSV
        </Button>
        <span className="h-3.5 w-px bg-border/80" />
        <Button
          type="button"
          variant={output.report.available ? "outline" : "ghost"}
          size="sm"
          className="rounded-none"
          disabled={!output.report.available || !output.report.url}
          onClick={() => openLink(output.report.url ?? "#")}
        >
          下载总结 DOCX
        </Button>
        <span className="h-3.5 w-px bg-border/80" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="rounded-none"
          onClick={() => sendChatPrompt("为什么某同学未被纳入资助关注")}
        >
          未纳入原因
        </Button>
      </div>
      {!output.candidate.available && output.candidate.reason ? (
        <ToolNote>{output.candidate.reason}</ToolNote>
      ) : null}
      {!output.report.available && output.report.reason ? (
        <ToolNote>{output.report.reason}</ToolNote>
      ) : null}
    </div>
  );
}

function renderTrendChart(output: StudentTrendChartCardData) {
  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconChartLine className="size-4" />}
        title={`${output.studentName}（${output.studentNo}）`}
        description={`批次 #${output.runNo} · 区间 ${output.range.startDate} ~ ${output.range.endDate}`}
        state="success"
      />
      <ToolContent>
        <div className="grid gap-2 sm:grid-cols-3">
          {metricItem("总金额", formatAmount(output.summary.totalAmount))}
          {metricItem("总笔数", `${output.summary.totalTxnCount}`)}
          {metricItem("无消费天数", `${output.summary.noConsumptionDays}`)}
        </div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={output.daily}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11 }}
                interval={Math.max(0, Math.ceil(output.daily.length / 7) - 1)}
              />
              <YAxis
                yAxisId="amount"
                orientation="left"
                axisLine={false}
                tickLine={false}
                width={42}
                tick={{ fontSize: 11 }}
              />
              <YAxis
                yAxisId="count"
                orientation="right"
                axisLine={false}
                tickLine={false}
                width={32}
                tick={{ fontSize: 11 }}
              />
              <Tooltip
                formatter={(value: number, name: string) =>
                  name === "totalAmount"
                    ? [formatAmount(value), "金额"]
                    : [`${value} 笔`, "次数"]
                }
              />
              <Bar
                yAxisId="count"
                dataKey="txnCount"
                name="txnCount"
                fill="var(--color-chart-2, #60a5fa)"
                radius={[3, 3, 0, 0]}
                maxBarSize={16}
              />
              <Line
                yAxisId="amount"
                type="monotone"
                dataKey="totalAmount"
                name="totalAmount"
                stroke="var(--color-chart-1, #0ea5e9)"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </ToolContent>
    </Tool>
  );
}

function renderQuickPromptActions(
  prompts:
    | Array<{
        label: string;
        prompt: string;
      }>
    | null
    | undefined
) {
  if (!Array.isArray(prompts) || prompts.length === 0) {
    return null;
  }

  const normalizedPrompts = prompts
    .map((item) => ({
      label: item.label.trim(),
      prompt: item.prompt.trim(),
    }))
    .filter((item) => item.label.length > 0 && item.prompt.length > 0);

  const deduped: Array<{ label: string; prompt: string }> = [];
  const seen = new Set<string>();
  for (const item of normalizedPrompts) {
    const key = item.prompt.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= 3) {
      break;
    }
  }

  if (deduped.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {deduped.map((item) => (
        <Button
          key={`${item.label}-${item.prompt}`}
          type="button"
          size="sm"
          variant="outline"
          className="h-7 text-xs"
          onClick={() => sendChatPrompt(item.prompt)}
        >
          {item.label}
        </Button>
      ))}
    </div>
  );
}

function renderStudentsGradeQueryCard(output: StudentsGradeQueryCardData) {
  if (output.status === "not_found") {
    return (
      <Tool state="error">
        <ToolHeader
          icon={<IconUsersGroup className="size-4" />}
          title="未匹配到可用年级"
          description={output.query ? `查询条件：${output.query}` : "请提供年级，例如 22级 / 23级 / 25级"}
          state="error"
        />
        <ToolContent>
          <ToolNote tone="error">未找到对应年级，请从下方推荐继续。</ToolNote>
          {renderQuickPromptActions(output.suggestions)}
        </ToolContent>
      </Tool>
    );
  }

  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconUsersGroup className="size-4" />}
        title={`${output.resolvedGrade} 年级学生情况`}
        description={`该年级 ${output.totalInGrade} 人，占全体学生 ${output.ratio.toFixed(2)}%`}
        state="success"
      />
      <ToolContent>
        <div className="grid gap-2 sm:grid-cols-3">
          {metricItem("该年级人数", output.totalInGrade)}
          {metricItem("全体学生数", output.totalStudents)}
          {metricItem("占比", `${output.ratio.toFixed(2)}%`)}
        </div>
        <div className="space-y-2">
          <div className="text-xs font-medium text-foreground">该年级学院分布（Top）</div>
          {output.topColleges.map((item) => (
            <div key={`${item.collegeName}-${item.count}`} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-foreground">{item.collegeName}</span>
                <span className="font-mono text-muted-foreground">
                  {item.count} 人 · {item.ratioInGrade.toFixed(2)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary/70"
                  style={{ width: `${Math.max(0, Math.min(100, item.ratioInGrade))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderStudentsOverviewCard(output: StudentsOverviewCardData) {
  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconUsersGroup className="size-4" />}
        title="学生列表总览"
        description="当前系统学生规模与学院覆盖情况"
        state="success"
      />
      <ToolContent>
        <div className="grid gap-2 sm:grid-cols-3">
          {metricItem("学生总数", output.totalStudents)}
          {metricItem("学院数", output.totalColleges)}
          {metricItem("年级数", output.totalGrades)}
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline" className="text-[11px]">
            原始数据区间：{output.dataRange.startDate ?? "-"} ~ {output.dataRange.endDate ?? "-"}
          </Badge>
        </div>
        <div className="space-y-2">
          <div className="text-xs font-medium text-foreground">学院占比（Top）</div>
          {output.topColleges.map((item) => (
            <div key={`${item.collegeName}-${item.count}`} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-foreground">{item.collegeName}</span>
                <span className="font-mono text-muted-foreground">
                  {item.count} 人 · {item.ratio.toFixed(2)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary/70"
                  style={{ width: `${Math.max(0, Math.min(100, item.ratio))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderStudentsCollegeDistributionCard(output: StudentsCollegeDistributionCardData) {
  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconBuilding className="size-4" />}
        title="学院学生比例分布"
        description={`按学院统计（总学生 ${output.totalStudents} 人）`}
        state="success"
      />
      <ToolContent>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={output.items} layout="vertical" margin={{ left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} />
              <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <YAxis
                type="category"
                dataKey="collegeName"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11 }}
                width={120}
              />
              <Tooltip formatter={(value: number) => [`${value} 人`, "人数"]} />
              <Bar dataKey="count" fill="var(--color-chart-2, #60a5fa)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ToolContent>
    </Tool>
  );
}

function renderStudentsGradeDistributionCard(output: StudentsGradeDistributionCardData) {
  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconUsersGroup className="size-4" />}
        title="年级学生分布"
        description={`按年级统计（总学生 ${output.totalStudents} 人）`}
        state="success"
      />
      <ToolContent>
        <div className="space-y-2">
          {output.items.map((item) => (
            <div key={`${item.grade}-${item.count}`} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-foreground">{item.grade}级</span>
                <span className="font-mono text-muted-foreground">
                  {item.count} 人 · {item.ratio.toFixed(2)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary/70"
                  style={{ width: `${Math.max(0, Math.min(100, item.ratio))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderStudentsCollegeQueryCard(output: StudentsCollegeQueryCardData) {
  if (output.status === "not_found") {
    return (
      <Tool state="error">
        <ToolHeader
          icon={<IconBuilding className="size-4" />}
          title="未匹配到学院"
          description={output.query ? `查询条件：${output.query}` : "请提供学院名称"}
          state="error"
        />
        <ToolContent>
          <ToolNote tone="error">未找到对应学院，请从下方建议继续。</ToolNote>
          {renderQuickPromptActions(output.suggestions)}
        </ToolContent>
      </Tool>
    );
  }

  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconBuilding className="size-4" />}
        title={`${output.resolvedCollege} 学生情况`}
        description={`该学院 ${output.totalInCollege} 人，占全体学生 ${output.ratio.toFixed(2)}%`}
        state="success"
      />
      <ToolContent>
        <div className="grid gap-2 sm:grid-cols-3">
          {metricItem("学院人数", output.totalInCollege)}
          {metricItem("全体学生数", output.totalStudents)}
          {metricItem("学院占比", `${output.ratio.toFixed(2)}%`)}
        </div>
        <div className="space-y-2">
          <div className="text-xs font-medium text-foreground">学院年级结构</div>
          {output.gradeDistribution.map((item) => (
            <div key={`${item.grade}-${item.count}`} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-foreground">{item.grade}级</span>
                <span className="font-mono text-muted-foreground">
                  {item.count} 人 · {item.ratioInCollege.toFixed(2)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary/70"
                  style={{ width: `${Math.max(0, Math.min(100, item.ratioInCollege))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderStudentLookupCard(output: StudentLookupCardData) {
  if (output.status === "not_found") {
    return (
      <Tool state="error">
        <ToolHeader
          icon={<IconUser className="size-4" />}
          title="未匹配到学生"
          description={output.query ? `查询条件：${output.query}` : "请补充学号或姓名"}
          state="error"
        />
        <ToolContent>
          <ToolNote tone="error">未找到可确认的学生，请使用下方建议继续。</ToolNote>
          {renderQuickPromptActions(
            output.suggestions.map((item) => ({
              label: item,
              prompt: item,
            }))
          )}
        </ToolContent>
      </Tool>
    );
  }

  if (output.status === "ambiguous") {
    return (
      <Tool state="success">
        <ToolHeader
          icon={<IconUser className="size-4" />}
          title={`同名学生 ${output.totalMatches} 人`}
          description={`查询“${output.query}”存在同名，请选择具体学号确认`}
          state="success"
        />
        <ToolContent>
          <div className="space-y-2">
            {output.candidates.map((candidate) => (
              <div
                key={candidate.studentNo}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-2"
              >
                <div className="min-w-0 text-xs">
                  <div className="font-medium text-foreground">
                    {candidate.name} · {candidate.studentNo}
                  </div>
                  <div className="truncate text-muted-foreground">
                    {candidate.collegeName} · {candidate.grade} · {candidate.className}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => sendChatPrompt(candidate.confirmPrompt)}
                >
                  选择该学生
                </Button>
              </div>
            ))}
          </div>
        </ToolContent>
      </Tool>
    );
  }

  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconUser className="size-4" />}
        title={`${output.student.name}（${output.student.studentNo}）`}
        description={`${output.student.collegeName} · ${output.student.grade} · ${output.student.className}`}
        state="success"
      />
      <ToolContent>
        <div className="grid gap-2 sm:grid-cols-3">
          {metricItem("专业", output.student.majorName)}
          {metricItem("累计金额", formatAmount(output.consumption.totalAmount))}
          {metricItem("累计笔数", output.consumption.totalTxnCount)}
          {metricItem("近30天金额", formatAmount(output.consumption.last30DaysAmount))}
          {metricItem(`${output.consumption.monthLabel}金额`, formatAmount(output.consumption.currentMonthAmount))}
          {metricItem(`${output.consumption.yearLabel}金额`, formatAmount(output.consumption.currentYearAmount))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline" className="text-[11px]">
            首次消费：{output.consumption.firstTxnDate ?? "-"}
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            最近消费：{output.consumption.lastTxnDate ?? "-"}
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            原始数据区间：{output.consumption.dataRangeStart ?? "-"} ~ {output.consumption.dataRangeEnd ?? "-"}
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            辅导员：{output.counselors.length > 0 ? output.counselors.join(" / ") : "未匹配"}
          </Badge>
        </div>
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderStudentNonCandidateExplainCard(output: StudentNonCandidateExplainCardData) {
  if (output.status === "not_found") {
    return (
      <Tool state="error">
        <ToolHeader
          icon={<IconUser className="size-4" />}
          title="未匹配到学生"
          description={output.query ? `查询条件：${output.query}` : "请补充姓名或学号"}
          state="error"
        />
        <ToolContent>
          <ToolNote tone="error">未找到可确认学生，请按下方建议继续。</ToolNote>
          {renderQuickPromptActions(
            output.suggestions.map((item) => ({
              label: item,
              prompt: item,
            }))
          )}
        </ToolContent>
      </Tool>
    );
  }

  if (output.status === "ambiguous") {
    return (
      <Tool state="success">
        <ToolHeader
          icon={<IconUser className="size-4" />}
          title={`同名学生 ${output.totalMatches} 人`}
          description={`查询“${output.query}”存在重名，请先确认具体学号`}
          state="success"
        />
        <ToolContent>
          <div className="space-y-2">
            {output.candidates.map((candidate) => (
              <div
                key={candidate.studentNo}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-2"
              >
                <div className="min-w-0 text-xs">
                  <div className="font-medium text-foreground">
                    {candidate.name} · {candidate.studentNo}
                  </div>
                  <div className="truncate text-muted-foreground">
                    {candidate.collegeName} · {candidate.grade} · {candidate.className}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => sendChatPrompt(candidate.confirmPrompt)}
                >
                  查看判定说明
                </Button>
              </div>
            ))}
          </div>
        </ToolContent>
      </Tool>
    );
  }

  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconUser className="size-4" />}
        title={`${output.student.name}（${output.student.studentNo}）判定说明`}
        description={`批次 #${output.run.runNo} · ${output.run.taskName} · ${output.run.startDate} ~ ${output.run.endDate}`}
        state="success"
      />
      <ToolContent>
        <div className="flex flex-wrap gap-2">
          <Badge variant={output.isCandidate ? "outline" : "secondary"} className="text-[11px]">
            判定结果：{output.isCandidate ? "已命中资助关注候选" : "未命中资助关注候选"}
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            统计周期：{output.run.dayCount} 天
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            统计状态：{output.run.statStatus}
          </Badge>
        </div>

        <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm leading-6 text-foreground">
          {output.explanation.summary}
          {output.explanation.highlights.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              {output.explanation.highlights.map((item, index) => (
                <li key={`${index}-${item}`}>{item}</li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="grid gap-2 sm:grid-cols-5">
          {metricItem("区间总金额", formatAmount(output.metrics.totalAmount))}
          {metricItem("区间总笔数", output.metrics.totalTxnCount)}
          {metricItem("消费天数", output.metrics.consumeDays)}
          {metricItem("月均消费笔数", output.metrics.avgMonthlyTxnCount)}
          {metricItem("日均消费金额", formatAmount(output.metrics.avgDailyAmount))}
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-foreground">规则条件判定</div>
          <div className="space-y-2">
            {output.conditions.map((condition) => (
              <div
                key={`${condition.metricKey}-${condition.operator}-${condition.thresholdValue}`}
                className="rounded-md border bg-background px-2.5 py-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">{condition.metricLabel}</span>
                  <Badge variant={condition.passed ? "outline" : "secondary"} className="text-[11px]">
                    {condition.passed ? "满足" : "未满足"}
                  </Badge>
                </div>
                <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                  实际值 {condition.actualValue} {condition.operator} 阈值 {condition.thresholdValue}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">{condition.summary}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={output.daily}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11 }}
                interval={Math.max(0, Math.ceil(output.daily.length / 8) - 1)}
              />
              <YAxis yAxisId="amount" axisLine={false} tickLine={false} width={42} tick={{ fontSize: 11 }} />
              <YAxis
                yAxisId="count"
                orientation="right"
                axisLine={false}
                tickLine={false}
                width={32}
                tick={{ fontSize: 11 }}
              />
              <Tooltip
                formatter={(value: number, name: string) =>
                  name === "totalAmount" ? [formatAmount(value), "金额"] : [`${value} 笔`, "次数"]
                }
              />
              <Bar
                yAxisId="amount"
                dataKey="totalAmount"
                name="totalAmount"
                fill="var(--color-chart-4, #2dd4bf)"
                radius={[3, 3, 0, 0]}
                maxBarSize={16}
              />
              <Line
                yAxisId="count"
                type="monotone"
                dataKey="txnCount"
                name="txnCount"
                stroke="var(--color-chart-1, #0ea5e9)"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderStudentConsumptionRangeCard(output: StudentConsumptionRangeCardData) {
  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconChartLine className="size-4" />}
        title={`${output.studentName}（${output.studentNo}）`}
        description={`${output.rangeLabel} · ${output.range.startDate} ~ ${output.range.endDate}`}
        state="success"
      />
      <ToolContent>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline" className="text-[11px]">
            原始数据区间：{output.dataRange.startDate ?? "-"} ~ {output.dataRange.endDate ?? "-"}
          </Badge>
          {output.note ? (
            <Badge variant="secondary" className="text-[11px]">
              {output.note}
            </Badge>
          ) : null}
        </div>
        <div className="grid gap-2 sm:grid-cols-5">
          {metricItem("总金额", formatAmount(output.summary.totalAmount))}
          {metricItem("总笔数", output.summary.totalTxnCount)}
          {metricItem("无消费天数", output.summary.noConsumptionDays)}
          {metricItem("峰值日金额", formatAmount(output.summary.peakAmount))}
          {metricItem("日均金额", formatAmount(output.summary.avgDailyAmount))}
        </div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={output.daily}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11 }}
                interval={Math.max(0, Math.ceil(output.daily.length / 8) - 1)}
              />
              <YAxis yAxisId="amount" axisLine={false} tickLine={false} width={42} tick={{ fontSize: 11 }} />
              <YAxis
                yAxisId="count"
                orientation="right"
                axisLine={false}
                tickLine={false}
                width={32}
                tick={{ fontSize: 11 }}
              />
              <Tooltip
                formatter={(value: number, name: string) =>
                  name === "totalAmount" ? [formatAmount(value), "金额"] : [`${value} 笔`, "次数"]
                }
              />
              <Bar
                yAxisId="amount"
                dataKey="totalAmount"
                name="totalAmount"
                fill="var(--color-chart-4, #2dd4bf)"
                radius={[3, 3, 0, 0]}
                maxBarSize={16}
              />
              <Line
                yAxisId="count"
                type="monotone"
                dataKey="txnCount"
                name="txnCount"
                stroke="var(--color-chart-1, #0ea5e9)"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        {renderQuickPromptActions(output.switchPrompts)}
      </ToolContent>
    </Tool>
  );
}

function renderViewerProfileCard(output: ViewerProfileCardData) {
  const isSsoUser = output.viewer.loginType === "SSO" || output.viewer.loginType === "MIXED";
  const stableId = output.viewer.stableId?.trim() || "-";
  const department =
    output.viewer.departmentName?.trim() ||
    output.viewer.departmentCode?.trim()
      ? `${output.viewer.departmentName?.trim() || "-"}${
          output.viewer.departmentCode?.trim()
            ? ` (${output.viewer.departmentCode.trim()})`
            : ""
        }`
      : "-";
  const identity =
    output.viewer.identityName?.trim() || output.viewer.identityType?.trim() || "-";
  const roles =
    output.viewer.roleNames.length > 0
      ? output.viewer.roleNames.join(" / ")
      : output.viewer.roleCodes.length > 0
        ? output.viewer.roleCodes.join(" / ")
        : "未分配";

  return (
    <Tool state="success">
      <ToolHeader
        icon={<IconUser className="size-4" />}
        title={`当前用户：${output.viewer.name || "未设置姓名"}`}
        description={output.context.pageLabel}
        state="success"
      />
      <ToolContent>
        <div className="grid gap-2 sm:grid-cols-3">
          {metricItem("姓名", output.viewer.name || "未设置姓名")}
          {isSsoUser ? metricItem("StableID", stableId) : metricItem("邮箱", output.viewer.email || "-")}
          {isSsoUser ? metricItem("部门", department) : null}
          {isSsoUser ? metricItem("身份", identity) : null}
          {metricItem("角色", roles)}
        </div>
        {renderQuickPromptActions(output.quickPrompts)}
      </ToolContent>
    </Tool>
  );
}

export function ChatToolResult({ part }: { part: ToolInvocationPart }) {
  if (part.state === "input-streaming" || part.state === "input-available") {
    return (
      <Tool state="loading">
        <ToolHeader title="工具执行中" description="正在获取结构化结果" state="loading" showStatus={false} />
        <ToolContent>
          <ToolNote>正在调用工具，请稍候…</ToolNote>
        </ToolContent>
      </Tool>
    );
  }

  if (part.state === "output-error" || part.state === "output-denied") {
    return (
      <Tool state="error">
        <ToolHeader title="工具执行失败" description="本次结果未成功返回" state="error" />
        <ToolContent>
          <ToolNote tone="error">{part.errorText || "工具执行失败。"}</ToolNote>
        </ToolContent>
      </Tool>
    );
  }

  if (part.state !== "output-available") {
    return null;
  }

  const output = part.output;

  if (isRunSummaryCardData(output)) {
    return (
      <Tool state="success">
        <ToolHeader
          icon={<IconListDetails className="size-4" />}
          title="最新批次状态"
          description={`批次 #${output.runNo} · ${output.taskName}`}
          state="success"
        />
        <ToolContent>{renderRunSummaryFallback(output)}</ToolContent>
      </Tool>
    );
  }

  if (isRunCandidateStructureCardData(output)) {
    return renderRunCandidateStructureCard(output);
  }

  if (isCounselorOverviewCardData(output)) {
    return renderCounselorOverviewCard(output);
  }

  if (isCounselorClassLoadTopCardData(output)) {
    return renderCounselorClassLoadTopCard(output);
  }

  if (isCounselorStudentLoadTopCardData(output)) {
    return renderCounselorStudentLoadTopCard(output);
  }

  if (isCounselorCollegeDistributionCardData(output)) {
    return renderCounselorCollegeDistributionCard(output);
  }

  if (isTransactionsMonthlyTrendCardData(output)) {
    return renderTransactionsMonthlyTrendCard(output);
  }

  if (isTransactionsDataRangeCardData(output)) {
    return renderTransactionsDataRangeCard(output);
  }

  if (isDownloadActionsCardData(output)) {
    return (
      <Tool state="success">
        <ToolHeader
          icon={<IconDownload className="size-4" />}
          title="文件下载入口"
          description={`批次 #${output.runNo} · ${output.taskName}`}
          state="success"
        />
        <ToolContent>{renderDownloadActionsFallback(output)}</ToolContent>
      </Tool>
    );
  }

  if (isStudentTrendCardData(output)) {
    return renderTrendChart(output);
  }

  if (isStudentsOverviewCardData(output)) {
    return renderStudentsOverviewCard(output);
  }

  if (isStudentsCollegeDistributionCardData(output)) {
    return renderStudentsCollegeDistributionCard(output);
  }

  if (isStudentsCollegeQueryCardData(output)) {
    return renderStudentsCollegeQueryCard(output);
  }

  if (isStudentsGradeDistributionCardData(output)) {
    return renderStudentsGradeDistributionCard(output);
  }

  if (isStudentsGradeQueryCardData(output)) {
    return renderStudentsGradeQueryCard(output);
  }

  if (isStudentLookupCardData(output)) {
    return renderStudentLookupCard(output);
  }

  if (isStudentNonCandidateExplainCardData(output)) {
    return renderStudentNonCandidateExplainCard(output);
  }

  if (isStudentConsumptionRangeCardData(output)) {
    return renderStudentConsumptionRangeCard(output);
  }

  if (isViewerProfileCardData(output)) {
    return renderViewerProfileCard(output);
  }

  return (
    <Tool state="error">
      <ToolHeader title="工具结果不可用" description="返回结构无法识别" state="error" />
      <ToolContent>
        <ToolNote tone="error">
          <span className="inline-flex items-center gap-1.5">
            <IconAlertCircle className="size-3.5" />
            工具已执行，但未返回可渲染的结果。
          </span>
        </ToolNote>
      </ToolContent>
    </Tool>
  );
}
