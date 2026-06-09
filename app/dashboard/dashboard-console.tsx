"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { useRouter } from "next/navigation";
import {
  IconChartHistogram,
  IconDownload,
  IconEye,
  IconFileText,
  IconCopy,
  IconFilter,
  IconCalendar,
  IconLoader2,
  IconSparkles,
  IconPlayerPause,
  IconPlayerPlay,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconUsers,
} from "@tabler/icons-react";
import { toast } from "sonner";

import { useDashboardViewer } from "@/components/dashboard-viewer-provider";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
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
import { Calendar } from "@/components/ui/calendar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { RunStudentDetailSheet } from "@/components/run-student-detail-sheet";
import {
  canWriteBusinessByRole,
  isCollegeRestrictedRole,
  resolveEffectiveAppRole,
} from "@/lib/role-scope";
import { cn } from "@/lib/utils";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";
import {
  isWindowLongerThan30Days,
  windowDaysInclusive,
} from "@/lib/stat/window";

export type DashboardModuleKey =
  | "overview"
  | "tasks"
  | "runs"
  | "users"
  | "api"
  | "settings"
  | "audit";

type RoleCode = "ADMIN" | "FUNDING_STAFF" | "SCHOOL_ADMIN" | "COLLEGE_ADMIN";
type RuleStatusValue = "ACTIVE" | "INACTIVE";
type RuleOperator = ">=" | "<=" | ">" | "<" | "=";
type RuleLogicGroup = "AND" | "OR";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type RuleCondition = {
  id: string;
  metricKey: string;
  operator: RuleOperator;
  thresholdValue: string;
  logicGroup: RuleLogicGroup;
};

type Rule = {
  id: string;
  name: string;
  status: RuleStatusValue;
  isDefault: boolean;
  conditions: RuleCondition[];
};

type RuleConditionDraft = {
  metricKey: string;
  operator: RuleOperator;
  thresholdValue: string;
  logicGroup: RuleLogicGroup;
};

type RuleDraft = {
  name: string;
  status: RuleStatusValue;
  conditions: RuleConditionDraft[];
};

type Task = {
  id: string;
  taskName: string;
  studentScopeType: "ALL" | "GRADE";
  studentScopeGrade?: string | null;
  studentScopeLabel?: string;
  runMode: "MANUAL" | "SCHEDULED";
  scheduleCron?: string | null;
  status: "ENABLED" | "DISABLED";
  startDate: string;
  endDate: string;
  createdBy: string;
  createdAt: string;
  rule: Rule;
  _count: {
    runs: number;
  };
};

type Run = {
  id: string;
  runNo: string;
  status: "PENDING" | "RUNNING" | "SUCCESS" | "FAILED";
  dataWatermark: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  errorMessage?: string | null;
  triggeredBy?: string | null;
  task: Task;
  candidateCount?: number;
  _count: {
    results: number;
  };
};

type RunListItem = {
  id: string;
  runNo: string;
  status: "PENDING" | "RUNNING" | "SUCCESS" | "FAILED";
  dataWatermark: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  triggeredBy?: string | null;
  task: {
    id: string;
    taskName: string;
    runMode: "MANUAL" | "SCHEDULED";
    status: "ENABLED" | "DISABLED";
    startDate: string;
    endDate: string;
  };
  candidateCount?: number;
  _count: {
    results: number;
  };
};

type OverviewRunStatus = "PENDING" | "RUNNING" | "SUCCESS" | "FAILED";
type OverviewAiStatus =
  | "NOT_STARTED"
  | "QUEUED"
  | "PROCESSING"
  | "SUCCESS"
  | "PARTIAL"
  | "FAILED"
  | "SKIPPED"
  | "CANCELED";

type OverviewQuickDownloadRun = {
  id: string;
  runNo: string;
  taskName: string;
  finishedAt?: string | null;
};

type OverviewRunItem = {
  id: string;
  runNo: string;
  taskName: string;
  status: OverviewRunStatus;
  aiStatus: OverviewAiStatus;
  candidateCount: number;
  resultCount: number;
  triggeredByName?: string | null;
  lastCompletedAt?: string | null;
  totalDurationMs?: number | null;
  canViewReport: boolean;
};

type OverviewCandidateItem = {
  id: string;
  studentNo: string;
  totalTxnCount: number;
  totalAmount: string;
  consumeDays: number;
  avgMonthlyTxnCount: string;
  avgDailyAmount: string;
  student: {
    studentNo: string;
    name: string;
    collegeCode: string;
    collegeName: string;
    majorName: string;
    grade: string;
    className: string;
  };
};

type OverviewPayload = {
  scale: {
    studentTotal: number;
    latestCandidateTotal: number;
    transactionTotal: number;
    dataRange: {
      startDate?: string | null;
      endDate?: string | null;
    };
  };
  ops: {
    taskTotal: number;
    enabledTaskTotal: number;
    runTotal: number;
    runStatusCounts: Record<OverviewRunStatus, number>;
  };
  ai: {
    runStatusCounts: Record<OverviewAiStatus, number>;
    usage: {
      calls: number;
      totalTokens: number;
      personalTokens: number;
      summaryTokens: number;
      firstAt?: string | null;
      lastAt?: string | null;
    };
  };
  audit: {
    total: number;
    actionCounts: Record<
      "LOGIN" | "QUERY" | "CREATE" | "UPDATE" | "DELETE" | "EXPORT" | "TASK_RUN",
      number
    >;
  };
  latestRun: OverviewRunItem | null;
  quickDownloads: {
    latestCandidateExportRun: OverviewQuickDownloadRun | null;
    latestReportDocxRun: OverviewQuickDownloadRun | null;
  };
  latestRunCandidates: {
    total: number;
    paging: {
      page: number;
      pageSize: number;
      total: number;
    };
    items: OverviewCandidateItem[];
  };
  refreshedAt?: string | null;
};

type ResultItem = {
  id: string;
  studentNo: string;
  totalTxnCount: number;
  totalAmount: string;
  consumeDays: number;
  avgMonthlyTxnCount: string;
  avgDailyAmount: string;
  isCandidate: boolean;
  conditionChecks?: Array<{
    metricKey: string;
    metricLabel: string;
    operator: string;
    logicGroup: string;
    thresholdValueOriginal: number;
    thresholdValueConverted: number;
    actualValue: number;
    actualMonthlyValue: number | null;
    conversionApplied: boolean;
    windowDays: number;
    passed: boolean;
    summary: string;
  }> | null;
  selectionReason?: {
    summary: string;
    matchedConditions: number;
    totalConditions: number;
    logicGroup: string;
    highlights: string[];
  } | null;
  analysisSignals?: {
    windowDays: number;
    totalTxnCount: number;
    consumeDays: number;
    maxDailyTxnCount: number;
    topDailyTxnCounts: Array<{ date: string; txnCount: number }>;
  } | null;
  student: {
    studentNo: string;
    name: string;
    collegeCode: string;
    collegeName: string;
    majorName: string;
    grade: string;
    className: string;
  };
};

type UserListItem = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
  roles: {
    code: string;
    name: string;
  }[];
};

type ExportJobItem = {
  id: string;
  runId: string;
  exportType: "CANDIDATE_LIST" | "SUMMARY";
  status: "PENDING" | "PROCESSING" | "SUCCESS" | "FAILED";
  filePath?: string | null;
  requestedBy: string;
  createdAt: string;
  finishedAt?: string | null;
  run: {
    id: string;
    runNo: string;
    task: {
      id: string;
      taskName: string;
    };
  };
};

type AuditLogItem = {
  id: string;
  userId?: string | null;
  action:
    | "LOGIN"
    | "QUERY"
    | "CREATE"
    | "UPDATE"
    | "DELETE"
    | "EXPORT"
    | "TASK_RUN";
  resourceType?: string | null;
  resourceId?: string | null;
  requestPayload?: unknown;
  ip?: string | null;
  createdAt: string;
};

type SystemConfig = {
  appTimezone: string;
  validTxnTypes: string[];
  defaultRule: {
    logic: string;
    conditions: string[];
  };
  runtime: {
    nodeVersion: string;
    appEnv: string;
  };
  auth: {
    betterAuthUrl?: string | null;
  };
};

type ResultsPayload = {
  items: ResultItem[];
  paging: {
    page: number;
    pageSize: number;
    total: number;
  };
};

type DashboardConsoleProps = {
  module: DashboardModuleKey;
};

type OpenApiScope = "runs.read" | "data.read" | "download.read" | "chat";

type OpenApiEndpointDoc = {
  key: string;
  method: "GET";
  path: string;
  description: string;
  scope: OpenApiScope;
  queryDescription?: string;
  curlPath: string;
};

const roleOptions: { code: RoleCode; label: string }[] = [
  { code: "ADMIN", label: "系统管理员" },
  { code: "FUNDING_STAFF", label: "演示运营" },
  { code: "SCHOOL_ADMIN", label: "校级管理员" },
  { code: "COLLEGE_ADMIN", label: "学院管理员" },
];

const compactControlClassName = "h-9";
const compactSelectTriggerClassName = "!h-9 !min-h-9 px-3 py-0";
const compactSelectContentProps = {
  side: "bottom" as const,
  sideOffset: 6,
  align: "start" as const,
  alignItemWithTrigger: false,
};
const taskScopeTypeLabelMap: Record<"ALL" | "GRADE", string> = {
  ALL: "全部学生",
  GRADE: "按年级",
};

const taskStatusLabelMap: Record<Task["status"], string> = {
  ENABLED: "启用",
  DISABLED: "停用",
};

const openApiEndpointDocs: OpenApiEndpointDoc[] = [
  {
    key: "runs",
    method: "GET",
    path: "/api/open/v1/runs",
    description: "执行批次列表（状态、耗时、AI 状态）",
    scope: "runs.read",
    queryDescription: "page, pageSize, status, taskId",
    curlPath: "/api/open/v1/runs?page=1&pageSize=14",
  },
  {
    key: "run-detail",
    method: "GET",
    path: "/api/open/v1/runs/{runId}",
    description: "批次详情与任务配置快照",
    scope: "runs.read",
    curlPath: "/api/open/v1/runs/1",
  },
  {
    key: "run-results",
    method: "GET",
    path: "/api/open/v1/runs/{runId}/results",
    description: "匹配学生明细分页与筛选",
    scope: "runs.read",
    queryDescription: "page, pageSize, isCandidate, collegeCode, grade",
    curlPath: "/api/open/v1/runs/1/results?page=1&pageSize=10&isCandidate=true",
  },
  {
    key: "run-summaries",
    method: "GET",
    path: "/api/open/v1/runs/{runId}/summaries",
    description: "批次维度汇总（学院/专业/年级）",
    scope: "runs.read",
    queryDescription: "dimensionType (COLLEGE | MAJOR | GRADE)",
    curlPath: "/api/open/v1/runs/1/summaries?dimensionType=COLLEGE",
  },
  {
    key: "run-ai-report",
    method: "GET",
    path: "/api/open/v1/runs/{runId}/ai-report",
    description: "AI 处理进度与总结文本",
    scope: "runs.read",
    curlPath: "/api/open/v1/runs/1/ai-report",
  },
  {
    key: "candidate-export",
    method: "GET",
    path: "/api/open/v1/runs/{runId}/candidate-export",
    description: "下载候选名单（CSV）",
    scope: "download.read",
    curlPath: "/api/open/v1/runs/1/candidate-export",
  },
  {
    key: "ai-report-docx",
    method: "GET",
    path: "/api/open/v1/runs/{runId}/ai-report/docx",
    description: "下载总结报告（DOCX）",
    scope: "download.read",
    curlPath: "/api/open/v1/runs/1/ai-report/docx",
  },
  {
    key: "students",
    method: "GET",
    path: "/api/open/v1/students",
    description: "学生列表与检索（字段与页面一致）",
    scope: "data.read",
    queryDescription: "page, pageSize, keyword, grade, collegeCode",
    curlPath: "/api/open/v1/students?page=1&pageSize=10&keyword=%E5%BC%A0",
  },
  {
    key: "counselor-classes",
    method: "GET",
    path: "/api/open/v1/counselor-classes",
    description: "辅导员带班关系列表",
    scope: "data.read",
    queryDescription: "page, pageSize, keyword, grade, className, isActive",
    curlPath: "/api/open/v1/counselor-classes?page=1&pageSize=10",
  },
  {
    key: "card-transactions",
    method: "GET",
    path: "/api/open/v1/card-transactions",
    description: "一卡通消费列表与区间筛选",
    scope: "data.read",
    queryDescription:
      "page, pageSize, keyword, studentNo, txnType, txnStatus, startDate, endDate",
    curlPath:
      "/api/open/v1/card-transactions?page=1&pageSize=10&startDate=2025-12-01&endDate=2025-12-31",
  },
];

const openApiScopeLabelMap: Record<OpenApiScope, string> = {
  "runs.read": "批次结果查询",
  "data.read": "基础数据查询",
  "download.read": "文件下载",
  chat: "对外聊天（预留）",
};

function buildOpenApiCurlCommand(baseUrl: string, path: string, token: string) {
  return `curl -H "Authorization: Bearer ${token}" "${baseUrl}${path}"`;
}

function resolveOpenApiToken(rawValue: string) {
  const value = rawValue.trim();
  return value || "pat_xxx";
}

function resolveOpenApiRunId(rawValue: string) {
  const value = rawValue.trim();
  return value || "<runId>";
}

function buildOpenApiRunsLookupCurlCommand(baseUrl: string, token: string) {
  return `curl -sS -H "Authorization: Bearer ${token}" "${baseUrl}/api/open/v1/runs?page=1&pageSize=20" | jq '.data.items[] | {runId:.id, runNo:.runNo, candidateCount:.candidateCount, canViewReport:.canViewReport, aiStatus:.aiStatus}'`;
}

function buildOpenApiCandidateCsvCurlCommand(baseUrl: string, runId: string, token: string) {
  return `curl -fL -H "Authorization: Bearer ${token}" "${baseUrl}/api/open/v1/runs/${runId}/candidate-export" -o "run-${runId}-candidate-list.csv"`;
}

function buildOpenApiAiReportDocxCurlCommand(baseUrl: string, runId: string, token: string) {
  return `curl -fL -H "Authorization: Bearer ${token}" "${baseUrl}/api/open/v1/runs/${runId}/ai-report/docx" -o "run-${runId}-ai-report.docx"`;
}

function buildOpenApiDocCurlCommand(
  doc: OpenApiEndpointDoc,
  baseUrl: string,
  token: string,
  runId: string
) {
  if (doc.key === "candidate-export") {
    return buildOpenApiCandidateCsvCurlCommand(baseUrl, runId, token);
  }
  if (doc.key === "ai-report-docx") {
    return buildOpenApiAiReportDocxCurlCommand(baseUrl, runId, token);
  }
  return buildOpenApiCurlCommand(baseUrl, doc.curlPath, token);
}

function taskStatusBadgeClass(status: Task["status"]) {
  if (status === "ENABLED") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
}

const runStatusLabelMap: Record<Run["status"], string> = {
  SUCCESS: "成功",
  FAILED: "失败",
  RUNNING: "运行中",
  PENDING: "排队中",
};

function runStatusBadgeClass(status: Run["status"] | RunListItem["status"]) {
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

function auditActionMeta(action?: string) {
  switch (action) {
    case "QUERY":
      return {
        label: "QUERY",
        className:
          "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
      };
    case "CREATE":
      return {
        label: "CREATE",
        className:
          "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300",
      };
    case "UPDATE":
      return {
        label: "UPDATE",
        className:
          "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
      };
    case "DELETE":
      return {
        label: "DELETE",
        className:
          "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
      };
    case "LOGIN":
      return {
        label: "LOGIN",
        className:
          "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300",
      };
    case "TASK_RUN":
      return {
        label: "TASK_RUN",
        className:
          "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
      };
    case "EXPORT":
      return {
        label: "EXPORT",
        className:
          "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300",
      };
    default:
      return {
        label: action || "UNKNOWN",
        className:
          "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-500/30 dark:bg-slate-500/10 dark:text-slate-300",
      };
  }
}

const ruleMetricOptions = [
  { value: "avg_monthly_txn_count", label: "月均消费笔数(avg_monthly_txn_count)" },
  { value: "avg_daily_amount", label: "日均消费金额(avg_daily_amount)" },
  { value: "total_txn_count", label: "总消费笔数(total_txn_count)" },
  { value: "total_amount", label: "总消费金额(total_amount)" },
  { value: "consume_days", label: "消费天数(consume_days)" },
] as const;

const ruleMetricLabelMap: Record<string, string> = Object.fromEntries(
  ruleMetricOptions.map((item) => [item.value, item.label])
);

const ruleOperatorOptions: RuleOperator[] = [">=", "<=", ">", "<", "="];
const ruleLogicOptions: RuleLogicGroup[] = ["AND", "OR"];

function normalizeOperator(raw: string): RuleOperator {
  return ruleOperatorOptions.includes(raw as RuleOperator)
    ? (raw as RuleOperator)
    : ">=";
}

function normalizeLogicGroup(raw: string): RuleLogicGroup {
  return raw === "OR" ? "OR" : "AND";
}

function createEmptyRuleCondition(): RuleConditionDraft {
  return {
    metricKey: ruleMetricOptions[0].value,
    operator: ">=",
    thresholdValue: "",
    logicGroup: "AND",
  };
}

function createEmptyRuleDraft(): RuleDraft {
  return {
    name: "",
    status: "ACTIVE",
    conditions: [createEmptyRuleCondition()],
  };
}

function toRuleDraft(rule: Rule): RuleDraft {
  return {
    name: rule.name,
    status: rule.status,
    conditions:
      rule.conditions.length > 0
        ? rule.conditions.map((condition) => ({
            metricKey: condition.metricKey,
            operator: normalizeOperator(condition.operator),
            thresholdValue: condition.thresholdValue,
            logicGroup: normalizeLogicGroup(condition.logicGroup),
          }))
        : [createEmptyRuleCondition()],
  };
}

function buildRulePayload(draft: RuleDraft) {
  const name = draft.name.trim();
  if (!name) {
    throw new Error("规则名称不能为空。");
  }

  if (draft.conditions.length === 0) {
    throw new Error("请至少保留 1 条规则条件。");
  }

  const metricKeySet = new Set<string>();
  const conditions = draft.conditions.map((condition, index) => {
    const row = index + 1;
    const metricKey = condition.metricKey.trim();

    if (!metricKey) {
      throw new Error(`第 ${row} 条条件缺少指标字段。`);
    }
    if (metricKeySet.has(metricKey)) {
      throw new Error(`第 ${row} 条条件的指标重复：${metricKey}`);
    }
    metricKeySet.add(metricKey);

    const rawThreshold = condition.thresholdValue.trim();
    if (!rawThreshold) {
      throw new Error(`第 ${row} 条条件阈值不能为空。`);
    }

    const thresholdValue = Number(rawThreshold);
    if (!Number.isFinite(thresholdValue)) {
      throw new Error(`第 ${row} 条条件阈值必须是数字。`);
    }

    return {
      metricKey,
      operator: condition.operator,
      thresholdValue,
      logicGroup: condition.logicGroup,
    };
  });

  return {
    name,
    status: draft.status,
    conditions,
  };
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

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    const text = await response.text();
    throw new Error(
      `接口返回非 JSON（${response.status}）：${text.slice(0, 120) || "Empty response"}`
    );
  }

  const body = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok || !body.success) {
    throw new Error(body.error?.message || `Request failed (${response.status})`);
  }

  return body.data;
}

function toDateInputValue(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function displayDate(value?: string | null) {
  return formatDateTimeInAppTimezone(value);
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

const integerFormatter = new Intl.NumberFormat("zh-CN");

function formatInteger(value?: number | null) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "-";
  }
  return integerFormatter.format(value);
}

function parseDateValue(value: string) {
  if (!value) {
    return undefined;
  }

  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) {
    return undefined;
  }

  return new Date(year, month - 1, day);
}

function roleLabel(code?: string) {
  if (!code) return "未分配";
  if (code === "AUDITOR") {
    return "校级管理员";
  }
  if (code === "COUNSELOR") {
    return "学院管理员";
  }
  return roleOptions.find((item) => item.code === code)?.label || code;
}

function normalizeRoleCodeForEditor(code?: string): RoleCode {
  if (code === "ADMIN") {
    return "ADMIN";
  }
  if (code === "FUNDING_STAFF") {
    return "FUNDING_STAFF";
  }
  if (code === "SCHOOL_ADMIN" || code === "AUDITOR") {
    return "SCHOOL_ADMIN";
  }
  if (code === "COLLEGE_ADMIN" || code === "COUNSELOR") {
    return "COLLEGE_ADMIN";
  }
  return "SCHOOL_ADMIN";
}

function ruleMetricLabel(metricKey: string) {
  return ruleMetricLabelMap[metricKey] ?? metricKey;
}

function taskStudentScopeText(task: Task) {
  const label = task.studentScopeLabel?.trim();
  if (label) {
    const normalized = label.toUpperCase();
    if (normalized === "ALL") {
      return "全部学生";
    }
    if (normalized === "GRADE") {
      return `年级：${task.studentScopeGrade || "-"}`;
    }
    return label;
  }

  if (task.studentScopeType === "GRADE") {
    return `年级：${task.studentScopeGrade || "-"}`;
  }
  return "全部学生";
}

function clampDateStringToRange(
  value: string,
  range: { startDate: string; endDate: string } | null
) {
  if (!value || !range) {
    return value;
  }
  if (value < range.startDate) {
    return range.startDate;
  }
  if (value > range.endDate) {
    return range.endDate;
  }
  return value;
}

export function DashboardConsole({ module }: DashboardConsoleProps) {
  const router = useRouter();
  const viewer = useDashboardViewer();
  const activeModule = module;
  const OVERVIEW_CANDIDATE_PAGE_SIZE = 10;

  const today = useMemo(() => new Date(), []);
  const startOfMonth = useMemo(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
    [today]
  );

  const appRole = useMemo(() => resolveEffectiveAppRole(viewer.roleCodes), [viewer.roleCodes]);
  const isCollegeRestricted = isCollegeRestrictedRole(appRole);
  const canWriteBusiness = canWriteBusinessByRole(appRole);
  const isAdmin = viewer.roleCodes.includes("ADMIN");
  const canAdminRead = isAdmin || viewer.roleCodes.includes("FUNDING_STAFF");
  const canViewOpenApiDocs = canAdminRead;
  const [openApiBaseUrl, setOpenApiBaseUrl] = useState("https://your-host");
  const [openApiTokenInput, setOpenApiTokenInput] = useState("");
  const [openApiRunIdInput, setOpenApiRunIdInput] = useState("");
  const [copyingAllCurl, setCopyingAllCurl] = useState(false);
  const [copyingCurlKey, setCopyingCurlKey] = useState<string | null>(null);
  const [copyingQuickCommandKey, setCopyingQuickCommandKey] = useState<string | null>(null);
  const [overviewData, setOverviewData] = useState<OverviewPayload | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewCandidatePage, setOverviewCandidatePage] = useState(1);
  const [overviewStudentDetail, setOverviewStudentDetail] =
    useState<OverviewCandidateItem | null>(null);
  const [downloadingOverviewCsvRunId, setDownloadingOverviewCsvRunId] = useState<
    string | null
  >(null);
  const [downloadingOverviewDocxRunId, setDownloadingOverviewDocxRunId] = useState<
    string | null
  >(null);

  const [rules, setRules] = useState<Rule[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [users, setUsers] = useState<UserListItem[]>([]);
  const [exportJobs, setExportJobs] = useState<ExportJobItem[]>([]);
  const [systemConfig, setSystemConfig] = useState<SystemConfig | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  const [loadingRules, setLoadingRules] = useState(false);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingExports, setLoadingExports] = useState(false);
  const [loadingSystemConfig, setLoadingSystemConfig] = useState(false);
  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);

  const [creatingTask, setCreatingTask] = useState(false);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);
  const [updatingTaskNameId, setUpdatingTaskNameId] = useState<string | null>(null);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);
  const [taskDeleteTarget, setTaskDeleteTarget] = useState<Task | null>(null);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [creatingExportType, setCreatingExportType] = useState<"CANDIDATE_LIST" | null>(
    null
  );

  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<Run | null>(null);
  const [loadingRun, setLoadingRun] = useState(false);

  const [results, setResults] = useState<ResultItem[]>([]);
  const [resultPaging, setResultPaging] = useState({
    page: 1,
    pageSize: 20,
    total: 0,
  });
  const [loadingResults, setLoadingResults] = useState(false);

  useEffect(() => {
    setOpenApiBaseUrl(window.location.origin);
  }, []);
  const [loadingTaskScopeCount, setLoadingTaskScopeCount] = useState(false);
  const [taskScopeStudentCount, setTaskScopeStudentCount] = useState<number | null>(null);
  const [taskScopeGradeOptions, setTaskScopeGradeOptions] = useState<string[]>([]);
  const [loadingTaskDateRange, setLoadingTaskDateRange] = useState(false);
  const [taskDateRange, setTaskDateRange] = useState<{
    startDate: string;
    endDate: string;
  } | null>(null);

  const [runFilters, setRunFilters] = useState({
    status: "all",
    taskId: "all",
  });

  const [resultFilters, setResultFilters] = useState({
    isCandidate: "true",
    collegeCode: "",
    grade: "",
  });

  const [auditFilters, setAuditFilters] = useState({
    action: "all",
    keyword: "",
    userId: "",
  });

  const [auditPaging, setAuditPaging] = useState({
    page: 1,
    pageSize: 14,
    total: 0,
  });

  const [taskNameDrafts, setTaskNameDrafts] = useState<Record<string, string>>({});
  const [userRoleDrafts, setUserRoleDrafts] = useState<Record<string, RoleCode>>({});
  const [ruleDrafts, setRuleDrafts] = useState<Record<string, RuleDraft>>({});
  const [savingRuleId, setSavingRuleId] = useState<string | null>(null);
  const [creatingRule, setCreatingRule] = useState(false);
  const [newRuleDraft, setNewRuleDraft] = useState<RuleDraft>(() =>
    createEmptyRuleDraft()
  );

  const [taskForm, setTaskForm] = useState({
    taskName: "",
    ruleId: "",
    startDate: toDateInputValue(startOfMonth),
    endDate: toDateInputValue(today),
    studentScopeType: "ALL" as "ALL" | "GRADE",
    studentScopeGrade: "",
    createdBy: viewer.email || viewer.name || "ADMIN_UI",
  });

  const selectableTaskRules = useMemo(
    () => rules.filter((rule) => rule.status === "ACTIVE"),
    [rules]
  );

  const selectedTaskRule = useMemo(
    () => rules.find((rule) => rule.id === taskForm.ruleId) ?? null,
    [rules, taskForm.ruleId]
  );
  const selectedTaskRuleOptionLabel = useMemo(() => {
    if (!selectedTaskRule) {
      return loadingRules ? "加载规则中..." : "请选择规则";
    }
    return selectedTaskRule.isDefault
      ? `${selectedTaskRule.name}（默认）`
      : selectedTaskRule.name;
  }, [loadingRules, selectedTaskRule]);
  const taskRuleNameById = useMemo(
    () => Object.fromEntries(rules.map((rule) => [rule.id, rule.name])) as Record<string, string>,
    [rules]
  );
  const selectedTaskStartDate = useMemo(
    () => parseDateValue(taskForm.startDate),
    [taskForm.startDate]
  );
  const selectedTaskEndDate = useMemo(
    () => parseDateValue(taskForm.endDate),
    [taskForm.endDate]
  );

  const taskWindowDays = useMemo(() => {
    if (!taskForm.startDate || !taskForm.endDate || taskForm.endDate < taskForm.startDate) {
      return 0;
    }
    return windowDaysInclusive(taskForm.startDate, taskForm.endDate);
  }, [taskForm.endDate, taskForm.startDate]);

  const isTaskWindowValid = useMemo(() => {
    if (!taskForm.startDate || !taskForm.endDate || taskForm.endDate < taskForm.startDate) {
      return false;
    }
    return isWindowLongerThan30Days(taskForm.startDate, taskForm.endDate);
  }, [taskForm.endDate, taskForm.startDate]);

  const loadTaskScopeMeta = useCallback(async () => {
    setLoadingTaskScopeCount(true);
    try {
      const search = new URLSearchParams({
        page: "1",
        pageSize: "1",
      });

      const grade = taskForm.studentScopeGrade.trim();
      if (taskForm.studentScopeType === "GRADE" && grade) {
        search.set("grade", grade);
      }

      const payload = await requestJson<{
        paging: { total: number };
        facets?: { gradeOptions?: string[] };
      }>(`/api/students?${search.toString()}`);

      setTaskScopeGradeOptions(payload.facets?.gradeOptions ?? []);
      if (taskForm.studentScopeType === "GRADE" && !grade) {
        setTaskScopeStudentCount(0);
      } else {
        setTaskScopeStudentCount(payload.paging.total);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载学生范围统计失败");
    } finally {
      setLoadingTaskScopeCount(false);
    }
  }, [taskForm.studentScopeGrade, taskForm.studentScopeType]);

  const loadTaskDateRange = useCallback(async () => {
    setLoadingTaskDateRange(true);
    try {
      const payload = await requestJson<{
        startDate: string | null;
        endDate: string | null;
      }>("/api/stat/tasks/date-range");

      if (!payload.startDate || !payload.endDate) {
        setTaskDateRange(null);
        return;
      }

      const range = {
        startDate: payload.startDate,
        endDate: payload.endDate,
      };
      setTaskDateRange(range);

      setTaskForm((prev) => {
        const nextStartDate = clampDateStringToRange(prev.startDate, range);
        const clampedEndDate = clampDateStringToRange(prev.endDate, range);
        const nextEndDate = clampedEndDate < nextStartDate ? nextStartDate : clampedEndDate;

        if (nextStartDate === prev.startDate && nextEndDate === prev.endDate) {
          return prev;
        }

        return {
          ...prev,
          startDate: nextStartDate,
          endDate: nextEndDate,
        };
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载交易日期区间失败");
    } finally {
      setLoadingTaskDateRange(false);
    }
  }, []);

  async function loadRules() {
    setLoadingRules(true);
    try {
      const payload = await requestJson<{ items: Rule[] }>("/api/stat/rules");
      setRules(payload.items);
      setRuleDrafts(() => {
        const next: Record<string, RuleDraft> = {};
        for (const rule of payload.items) {
          next[rule.id] = toRuleDraft(rule);
        }
        return next;
      });

      const activeRules = payload.items.filter((rule) => rule.status === "ACTIVE");
      const defaultRule = activeRules.find((rule) => rule.isDefault) ?? activeRules[0];

      setTaskForm((prev) => {
        const currentRuleIsActive = activeRules.some((rule) => rule.id === prev.ruleId);
        if (currentRuleIsActive) {
          return prev;
        }

        return {
          ...prev,
          ruleId: defaultRule?.id ?? "",
        };
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载规则失败");
    } finally {
      setLoadingRules(false);
    }
  }

  function updateRuleDraft(ruleId: string, updater: (draft: RuleDraft) => RuleDraft) {
    setRuleDrafts((prev) => {
      const current = prev[ruleId];
      if (!current) {
        return prev;
      }
      return {
        ...prev,
        [ruleId]: updater(current),
      };
    });
  }

  function handleRuleConditionChange(
    ruleId: string,
    index: number,
    key: keyof RuleConditionDraft,
    value: string | null
  ) {
    const safeValue = value ?? "";

    updateRuleDraft(ruleId, (draft) => ({
      ...draft,
      conditions: draft.conditions.map((condition, conditionIndex) => {
        if (conditionIndex !== index) {
          return condition;
        }

        if (key === "operator") {
          return {
            ...condition,
            operator: normalizeOperator(safeValue),
          };
        }

        if (key === "logicGroup") {
          return {
            ...condition,
            logicGroup: normalizeLogicGroup(safeValue),
          };
        }

        return {
          ...condition,
          [key]: safeValue,
        };
      }),
    }));
  }

  function handleAddRuleCondition(ruleId: string) {
    updateRuleDraft(ruleId, (draft) => ({
      ...draft,
      conditions: [...draft.conditions, createEmptyRuleCondition()],
    }));
  }

  function handleRemoveRuleCondition(ruleId: string, index: number) {
    const draft = ruleDrafts[ruleId];
    if (!draft || draft.conditions.length <= 1) {
      toast.error("规则至少保留 1 条条件。");
      return;
    }

    updateRuleDraft(ruleId, (nextDraft) => ({
      ...nextDraft,
      conditions: nextDraft.conditions.filter((_, conditionIndex) => conditionIndex !== index),
    }));
  }

  async function handleSaveRule(ruleId: string) {
    const draft = ruleDrafts[ruleId];
    if (!draft) {
      toast.error("规则草稿不存在，请刷新后重试。");
      return;
    }

    let payload: ReturnType<typeof buildRulePayload>;
    try {
      payload = buildRulePayload(draft);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "规则参数不合法。");
      return;
    }

    setSavingRuleId(ruleId);
    try {
      await requestJson<Rule>(`/api/stat/rules/${ruleId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      toast.success("规则已保存");
      await loadRules();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存规则失败");
    } finally {
      setSavingRuleId(null);
    }
  }

  function handleNewRuleConditionChange(
    index: number,
    key: keyof RuleConditionDraft,
    value: string | null
  ) {
    const safeValue = value ?? "";

    setNewRuleDraft((prev) => ({
      ...prev,
      conditions: prev.conditions.map((condition, conditionIndex) => {
        if (conditionIndex !== index) {
          return condition;
        }

        if (key === "operator") {
          return {
            ...condition,
            operator: normalizeOperator(safeValue),
          };
        }

        if (key === "logicGroup") {
          return {
            ...condition,
            logicGroup: normalizeLogicGroup(safeValue),
          };
        }

        return {
          ...condition,
          [key]: safeValue,
        };
      }),
    }));
  }

  function handleAddNewRuleCondition() {
    setNewRuleDraft((prev) => ({
      ...prev,
      conditions: [...prev.conditions, createEmptyRuleCondition()],
    }));
  }

  function handleRemoveNewRuleCondition(index: number) {
    setNewRuleDraft((prev) => {
      if (prev.conditions.length <= 1) {
        toast.error("规则至少保留 1 条条件。");
        return prev;
      }

      return {
        ...prev,
        conditions: prev.conditions.filter((_, conditionIndex) => conditionIndex !== index),
      };
    });
  }

  async function handleCreateRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    let payload: ReturnType<typeof buildRulePayload>;
    try {
      payload = buildRulePayload(newRuleDraft);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "规则参数不合法。");
      return;
    }

    setCreatingRule(true);
    try {
      const createdRule = await requestJson<Rule>("/api/stat/rules", {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          createdBy: viewer.email || viewer.name || "ADMIN_UI",
        }),
      });
      toast.success("规则创建成功");
      setNewRuleDraft(createEmptyRuleDraft());
      await loadRules();
      setTaskForm((prev) => ({
        ...prev,
        ruleId: createdRule.id,
      }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建规则失败");
    } finally {
      setCreatingRule(false);
    }
  }

  async function loadTasks() {
    setLoadingTasks(true);
    try {
      const payload = await requestJson<{ items: Task[]; paging: { total: number } }>(
        "/api/stat/tasks?page=1&pageSize=50"
      );
      setTasks(payload.items);
      setTaskNameDrafts(
        Object.fromEntries(payload.items.map((task) => [task.id, task.taskName]))
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载任务失败");
    } finally {
      setLoadingTasks(false);
    }
  }

  async function loadRuns() {
    setLoadingRuns(true);
    try {
      const search = new URLSearchParams({
        page: "1",
        pageSize: "30",
      });

      if (runFilters.status !== "all") {
        search.set("status", runFilters.status);
      }
      if (runFilters.taskId !== "all") {
        search.set("taskId", runFilters.taskId);
      }

      const payload = await requestJson<{
        items: RunListItem[];
        paging: { page: number; pageSize: number; total: number };
      }>(`/api/stat/runs?${search.toString()}`);

      setRuns(payload.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载批次失败");
    } finally {
      setLoadingRuns(false);
    }
  }

  async function loadOverview(page = 1) {
    setLoadingOverview(true);
    try {
      const search = new URLSearchParams({
        candidatePage: String(page),
        candidatePageSize: String(OVERVIEW_CANDIDATE_PAGE_SIZE),
      });
      const payload = await requestJson<OverviewPayload>(
        `/api/dashboard/overview?${search.toString()}`
      );
      setOverviewData(payload);
      setOverviewCandidatePage(payload.latestRunCandidates.paging.page || page);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载总览失败");
    } finally {
      setLoadingOverview(false);
    }
  }

  async function handleOverviewCandidateDownload(run: OverviewQuickDownloadRun) {
    setDownloadingOverviewCsvRunId(run.id);
    try {
      const response = await fetch(`/api/stat/runs/${run.id}/candidate-export`, {
        method: "GET",
        cache: "no-store",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(payload?.error?.message || "下载名单失败");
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
      toast.error(error instanceof Error ? error.message : "下载名单失败");
    } finally {
      setDownloadingOverviewCsvRunId(null);
    }
  }

  async function handleOverviewReportDownload(run: OverviewQuickDownloadRun) {
    setDownloadingOverviewDocxRunId(run.id);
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
      setDownloadingOverviewDocxRunId(null);
    }
  }

  async function loadRun(runId: string) {
    setLoadingRun(true);
    try {
      const payload = await requestJson<Run>(`/api/stat/runs/${runId}`);
      setActiveRun(payload);
      setActiveRunId(runId);
    } finally {
      setLoadingRun(false);
    }
  }

  async function loadResults(runId: string, page = 1) {
    setLoadingResults(true);
    try {
      const search = new URLSearchParams({
        page: String(page),
        pageSize: "20",
      });

      search.set("isCandidate", resultFilters.isCandidate);
      if (resultFilters.collegeCode.trim()) {
        search.set("collegeCode", resultFilters.collegeCode.trim());
      }
      if (resultFilters.grade.trim()) {
        search.set("grade", resultFilters.grade.trim());
      }

      const payload = await requestJson<ResultsPayload>(
        `/api/stat/runs/${runId}/results?${search.toString()}`
      );
      setResults(payload.items);
      setResultPaging(payload.paging);
    } finally {
      setLoadingResults(false);
    }
  }

  async function loadUsers() {
    if (!canAdminRead) return;

    setLoadingUsers(true);
    try {
      const payload = await requestJson<{
        items: UserListItem[];
        paging: { page: number; pageSize: number; total: number };
      }>("/api/admin/users?page=1&pageSize=100");

      setUsers(payload.items);
      setUserRoleDrafts((prev) => {
        const next = { ...prev };
        for (const user of payload.items) {
          next[user.id] = normalizeRoleCodeForEditor(user.roles[0]?.code);
        }
        return next;
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载用户失败");
    } finally {
      setLoadingUsers(false);
    }
  }

  async function loadExportJobs(runId?: string | null) {
    if (!runId) {
      setExportJobs([]);
      return;
    }

    setLoadingExports(true);
    try {
      const payload = await requestJson<{
        items: ExportJobItem[];
        paging: { page: number; pageSize: number; total: number };
      }>(`/api/exports?page=1&pageSize=20&runId=${runId}`);
      setExportJobs(
        payload.items.filter((item) => item.exportType === "CANDIDATE_LIST")
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载导出任务失败");
    } finally {
      setLoadingExports(false);
    }
  }

  async function loadSystemConfig() {
    if (!canAdminRead) return;

    setLoadingSystemConfig(true);
    try {
      const payload = await requestJson<SystemConfig>("/api/admin/system-config");
      setSystemConfig(payload);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载系统配置失败");
    } finally {
      setLoadingSystemConfig(false);
    }
  }

  async function loadAuditLogs(page = 1) {
    if (!canAdminRead) return;

    setLoadingAuditLogs(true);
    try {
      const search = new URLSearchParams({
        page: String(page),
        pageSize: String(auditPaging.pageSize),
      });

      if (auditFilters.action !== "all") {
        search.set("action", auditFilters.action);
      }
      if (auditFilters.keyword.trim()) {
        search.set("keyword", auditFilters.keyword.trim());
      }
      if (auditFilters.userId.trim()) {
        search.set("userId", auditFilters.userId.trim());
      }

      const payload = await requestJson<{
        items: AuditLogItem[];
        paging: { page: number; pageSize: number; total: number };
      }>(`/api/admin/audit-logs?${search.toString()}`);

      setAuditLogs(payload.items);
      setAuditPaging(payload.paging);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载审计日志失败");
    } finally {
      setLoadingAuditLogs(false);
    }
  }

  async function handleCreateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!taskDateRange) {
      toast.error("暂无可用原始交易数据，暂时不能创建任务。");
      return;
    }
    if (!taskForm.ruleId) {
      toast.error("请先选择规则。");
      return;
    }
    if (!taskForm.startDate || !taskForm.endDate) {
      toast.error("请选择任务开始和结束日期。");
      return;
    }
    if (taskForm.endDate < taskForm.startDate) {
      toast.error("结束日期不能早于开始日期。");
      return;
    }
    if (
      taskForm.startDate < taskDateRange.startDate ||
      taskForm.endDate > taskDateRange.endDate
    ) {
      toast.error(
        `请选择原始交易数据区间内的日期（${taskDateRange.startDate} ~ ${taskDateRange.endDate}）。`
      );
      return;
    }
    if (!isWindowLongerThan30Days(taskForm.startDate, taskForm.endDate)) {
      toast.error("统计区间必须大于30天。");
      return;
    }
    if (
      taskForm.studentScopeType === "GRADE" &&
      !taskForm.studentScopeGrade.trim()
    ) {
      toast.error("请选择学生年级。");
      return;
    }

    const selectedRule = rules.find((rule) => rule.id === taskForm.ruleId);
    if (!selectedRule || selectedRule.status !== "ACTIVE") {
      toast.error("请选择启用状态的规则。");
      return;
    }

    setCreatingTask(true);
    try {
      await requestJson<Task>("/api/stat/tasks", {
        method: "POST",
        body: JSON.stringify({
          taskName: taskForm.taskName,
          ruleId: taskForm.ruleId,
          startDate: taskForm.startDate,
          endDate: taskForm.endDate,
          studentScopeType: taskForm.studentScopeType,
          studentScopeGrade:
            taskForm.studentScopeType === "GRADE"
              ? taskForm.studentScopeGrade.trim() || undefined
              : undefined,
          createdBy: taskForm.createdBy,
        }),
      });

      toast.success("任务创建成功");
      setTaskForm((prev) => ({ ...prev, taskName: "" }));
      await Promise.all([loadTasks(), loadRuns()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "任务创建失败");
    } finally {
      setCreatingTask(false);
    }
  }

  async function handleUpdateTaskStatus(task: Task) {
    const nextStatus = task.status === "ENABLED" ? "DISABLED" : "ENABLED";
    setUpdatingTaskId(task.id);
    try {
      await requestJson<Task>(`/api/stat/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: nextStatus,
        }),
      });

      toast.success(`任务已${nextStatus === "ENABLED" ? "启用" : "停用"}`);
      await loadTasks();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新任务状态失败");
    } finally {
      setUpdatingTaskId(null);
    }
  }

  async function handleUpdateTaskName(task: Task) {
    const draftValue = (taskNameDrafts[task.id] ?? task.taskName).trim();
    if (!draftValue) {
      toast.error("任务名称不能为空。");
      return;
    }

    if (draftValue === task.taskName) {
      toast.message("任务名称未变化。");
      return;
    }

    setUpdatingTaskNameId(task.id);
    try {
      await requestJson<Task>(`/api/stat/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          taskName: draftValue,
        }),
      });

      toast.success("任务名称已更新");
      await Promise.all([loadTasks(), loadRuns()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新任务名称失败");
    } finally {
      setUpdatingTaskNameId(null);
    }
  }

  function handleDeleteTask(task: Task) {
    setTaskDeleteTarget(task);
  }

  async function handleConfirmDeleteTask() {
    if (!taskDeleteTarget) {
      return;
    }

    const deletingTask = taskDeleteTarget;
    setDeletingTaskId(deletingTask.id);
    try {
      await requestJson<{ id: string; deleted: boolean }>(
        `/api/stat/tasks/${deletingTask.id}`,
        {
          method: "DELETE",
        }
      );
      toast.success("任务已删除");
      setTaskDeleteTarget(null);
      await Promise.all([loadTasks(), loadRuns()]);

      if (activeRun?.task?.id === deletingTask.id) {
        setActiveRun(null);
        setActiveRunId(null);
        setResults([]);
        setExportJobs([]);
        setResultPaging((prev) => ({ ...prev, page: 1, total: 0 }));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除任务失败");
    } finally {
      setDeletingTaskId(null);
    }
  }

  async function handleRunTask(taskId: string) {
    setRunningTaskId(taskId);
    try {
      const payload = await requestJson<{ runId: string }>(
        `/api/stat/tasks/${taskId}/run`,
        {
          method: "POST",
          body: JSON.stringify({
            triggeredBy: taskForm.createdBy || viewer.email || "ADMIN_UI",
          }),
        }
      );

      toast.success("任务执行完成");
      await Promise.all([
        loadTasks(),
        loadRuns(),
        loadRun(payload.runId),
        loadResults(payload.runId, 1),
        loadExportJobs(payload.runId),
      ]);
      router.push(`/dashboard/runs/${payload.runId}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "执行任务失败");
    } finally {
      setRunningTaskId(null);
    }
  }

  async function handleLoadRunDetail(runId: string) {
    try {
      await Promise.all([
        loadRun(runId),
        loadResults(runId, 1),
        loadExportJobs(runId),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询批次详情失败");
    }
  }

  async function handleSearchResults(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeRunId) return;

    try {
      await loadResults(activeRunId, 1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询结果失败");
    }
  }

  async function handleUpdateUserRole(userId: string) {
    const roleCode = userRoleDrafts[userId];
    if (!roleCode) {
      toast.error("请选择角色");
      return;
    }

    setUpdatingUserId(userId);
    try {
      await requestJson(`/api/admin/users/${userId}/roles`, {
        method: "PUT",
        body: JSON.stringify({
          roleCodes: [roleCode],
        }),
      });

      toast.success("角色更新成功");
      await loadUsers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "角色更新失败");
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleCreateExport(exportType: "CANDIDATE_LIST") {
    if (!activeRunId) {
      toast.error("请先选择批次。");
      return;
    }

    setCreatingExportType(exportType);
    try {
      await requestJson<ExportJobItem>("/api/exports", {
        method: "POST",
        body: JSON.stringify({
          runId: activeRunId,
          exportType,
        }),
      });

      toast.success("导出任务已生成");
      await loadExportJobs(activeRunId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建导出任务失败");
    } finally {
      setCreatingExportType(null);
    }
  }

  function handleDownloadExport(jobId: string) {
    window.open(`/api/exports/${jobId}/download`, "_blank", "noopener,noreferrer");
  }

  async function handleCopyOpenApiCurl(doc: OpenApiEndpointDoc) {
    setCopyingCurlKey(doc.key);
    try {
      const command = buildOpenApiDocCurlCommand(
        doc,
        openApiBaseUrl,
        resolveOpenApiToken(openApiTokenInput),
        resolveOpenApiRunId(openApiRunIdInput)
      );
      await navigator.clipboard.writeText(command);
      toast.success("curl 已复制");
    } catch {
      toast.error("复制失败，请手动复制");
    } finally {
      setCopyingCurlKey(null);
    }
  }

  async function handleCopyAllOpenApiCurl() {
    setCopyingAllCurl(true);
    try {
      const token = resolveOpenApiToken(openApiTokenInput);
      const runId = resolveOpenApiRunId(openApiRunIdInput);
      const commands = openApiEndpointDocs
        .map((doc) => buildOpenApiDocCurlCommand(doc, openApiBaseUrl, token, runId))
        .join("\n\n");
      await navigator.clipboard.writeText(commands);
      toast.success("全部 curl 命令已复制");
    } catch {
      toast.error("复制失败，请手动复制");
    } finally {
      setCopyingAllCurl(false);
    }
  }

  async function handleCopyOpenApiQuickCommand(key: string, command: string) {
    setCopyingQuickCommandKey(key);
    try {
      await navigator.clipboard.writeText(command);
      toast.success("命令已复制");
    } catch {
      toast.error("复制失败，请手动复制");
    } finally {
      setCopyingQuickCommandKey(null);
    }
  }

  async function handleSearchAudit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await loadAuditLogs(1);
  }

  useEffect(() => {
    void loadTaskScopeMeta();
  }, [loadTaskScopeMeta]);

  useEffect(() => {
    void Promise.all([loadRules(), loadTasks(), loadRuns(), loadTaskDateRange()]);
    if (canAdminRead) {
      void Promise.all([loadUsers(), loadSystemConfig(), loadAuditLogs(1)]);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeModule === "overview") {
      setOverviewCandidatePage(1);
      void loadOverview(1);
    }
  }, [activeModule]);

  const totalPages = Math.max(1, Math.ceil(resultPaging.total / resultPaging.pageSize));
  const overviewCandidateTotalPages = Math.max(
    1,
    Math.ceil(
      (overviewData?.latestRunCandidates.paging.total ?? 0) /
        (overviewData?.latestRunCandidates.paging.pageSize || OVERVIEW_CANDIDATE_PAGE_SIZE)
    )
  );
  const auditTotalPages = Math.max(
    1,
    Math.ceil(auditPaging.total / auditPaging.pageSize)
  );
  const hasRunFilters = runFilters.status !== "all" || runFilters.taskId !== "all";
  const selectedRunStatusLabel =
    runFilters.status === "all"
      ? "全部状态"
      : runStatusLabelMap[runFilters.status as Run["status"]] || runFilters.status;
  const selectedRunTaskLabel =
    runFilters.taskId === "all"
      ? "全部任务"
      : tasks.find((task) => task.id === runFilters.taskId)?.taskName || "全部任务";
  const consoleContainerClassName = cn(
    "space-y-4",
    activeModule === "runs"
      ? "min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30 px-4 py-6 sm:px-6 lg:px-8"
      : "px-4 py-4 lg:px-6"
  );

  return (
    <div className={consoleContainerClassName}>
      <Tabs value={activeModule}>

        <TabsContent value="overview" className="space-y-4">
          <div className="rounded-xl border bg-card shadow-sm">
            <div className="border-b p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IconChartHistogram className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium text-foreground">系统运营总览</span>
                  {overviewData?.refreshedAt ? (
                    <Badge variant="secondary" className="ml-1 text-xs">
                      更新于 {displayDate(overviewData.refreshedAt)}
                    </Badge>
                  ) : null}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadOverview(overviewCandidatePage)}
                  disabled={loadingOverview}
                >
                  <IconRefresh data-icon="inline-start" />
                  {loadingOverview ? "刷新中..." : "刷新"}
                </Button>
              </div>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              {!overviewData ? (
                <div className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                  {loadingOverview ? "总览加载中..." : "暂无总览数据"}
                </div>
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="text-xs text-muted-foreground">学生总数</div>
                      <div className="mt-1 text-xl font-semibold tabular-nums">
                        {formatInteger(overviewData.scale.studentTotal)}
                      </div>
                    </div>
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="text-xs text-muted-foreground">最新候选人数</div>
                      <div className="mt-1 text-xl font-semibold tabular-nums">
                        {formatInteger(overviewData.scale.latestCandidateTotal)}
                      </div>
                    </div>
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="text-xs text-muted-foreground">消费记录总数</div>
                      <div className="mt-1 text-xl font-semibold tabular-nums">
                        {formatInteger(overviewData.scale.transactionTotal)}
                      </div>
                    </div>
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="text-xs text-muted-foreground">原始交易区间</div>
                      <div className="mt-1 text-sm font-medium tabular-nums">
                        {(overviewData.scale.dataRange.startDate || "-") +
                          " ~ " +
                          (overviewData.scale.dataRange.endDate || "-")}
                      </div>
                    </div>
                  </div>

                  {!isCollegeRestricted ? (
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                      <div className="rounded-lg border bg-muted/30 p-3">
                        <div className="text-xs text-muted-foreground">统计任务</div>
                        <div className="mt-1 text-xl font-semibold tabular-nums">
                          {formatInteger(overviewData.ops.taskTotal)}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          启用 {formatInteger(overviewData.ops.enabledTaskTotal)}
                        </div>
                      </div>
                      <div className="rounded-lg border bg-muted/30 p-3">
                        <div className="text-xs text-muted-foreground">执行批次</div>
                        <div className="mt-1 text-xl font-semibold tabular-nums">
                          {formatInteger(overviewData.ops.runTotal)}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1 text-xs">
                          <Badge variant="outline" className={runStatusBadgeClass("SUCCESS")}>
                            成功 {formatInteger(overviewData.ops.runStatusCounts.SUCCESS)}
                          </Badge>
                          <Badge variant="outline" className={runStatusBadgeClass("FAILED")}>
                            失败 {formatInteger(overviewData.ops.runStatusCounts.FAILED)}
                          </Badge>
                        </div>
                      </div>
                      <div className="rounded-lg border bg-muted/30 p-3">
                        <div className="text-xs text-muted-foreground">AI Token 用量</div>
                        <div className="mt-1 text-xl font-semibold tabular-nums">
                          {formatInteger(overviewData.ai.usage.totalTokens)}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          个人 {formatInteger(overviewData.ai.usage.personalTokens)} / 总结{" "}
                          {formatInteger(overviewData.ai.usage.summaryTokens)}
                        </div>
                      </div>
                      <div className="rounded-lg border bg-muted/30 p-3">
                        <div className="text-xs text-muted-foreground">审计日志</div>
                        <div className="mt-1 text-xl font-semibold tabular-nums">
                          {formatInteger(overviewData.audit.total)}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          查询 {formatInteger(overviewData.audit.actionCounts.QUERY)} / 导出{" "}
                          {formatInteger(overviewData.audit.actionCounts.EXPORT)}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  <div className="rounded-lg border p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                          <IconSparkles className="h-4 w-4 text-muted-foreground" />
                          快捷查看与下载
                        </div>
                        <div className="text-xs text-muted-foreground">
                          最新批次：
                          {overviewData.latestRun
                            ? ` ${overviewData.latestRun.runNo} · ${overviewData.latestRun.taskName}`
                            : " -"}
                        </div>
                      </div>
                      <div
                        data-slot="button-group"
                        className="inline-flex items-center overflow-hidden rounded-lg border border-border/70"
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="rounded-none"
                          disabled={!overviewData.latestRun}
                          onClick={() => {
                            if (overviewData.latestRun) {
                              router.push(`/dashboard/runs/${overviewData.latestRun.id}`);
                            }
                          }}
                        >
                          <IconEye data-icon="inline-start" />
                          查看最新批次
                        </Button>
                        <span className="h-3.5 w-px bg-border/80" />
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="rounded-none"
                          disabled={
                            !overviewData.quickDownloads.latestCandidateExportRun ||
                            downloadingOverviewCsvRunId !== null
                          }
                          onClick={() => {
                            if (overviewData.quickDownloads.latestCandidateExportRun) {
                              void handleOverviewCandidateDownload(
                                overviewData.quickDownloads.latestCandidateExportRun
                              );
                            }
                          }}
                        >
                          <IconDownload data-icon="inline-start" />
                          {downloadingOverviewCsvRunId ? "下载中..." : "下载名单 CSV"}
                        </Button>
                        <span className="h-3.5 w-px bg-border/80" />
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="rounded-none"
                          disabled={
                            !overviewData.quickDownloads.latestReportDocxRun ||
                            downloadingOverviewDocxRunId !== null
                          }
                          onClick={() => {
                            if (overviewData.quickDownloads.latestReportDocxRun) {
                              void handleOverviewReportDownload(
                                overviewData.quickDownloads.latestReportDocxRun
                              );
                            }
                          }}
                        >
                          <IconFileText data-icon="inline-start" />
                          {downloadingOverviewDocxRunId ? "下载中..." : "下载总结 DOCX"}
                        </Button>
                      </div>
                    </div>

                    <div className="grid gap-2 text-xs text-muted-foreground md:grid-cols-2">
                      <div>
                        名单来源：
                        {overviewData.quickDownloads.latestCandidateExportRun
                          ? ` ${overviewData.quickDownloads.latestCandidateExportRun.runNo} · ${displayDate(
                              overviewData.quickDownloads.latestCandidateExportRun.finishedAt
                            )}`
                          : " 暂无可下载批次"}
                      </div>
                      <div>
                        总结来源：
                        {overviewData.quickDownloads.latestReportDocxRun
                          ? ` ${overviewData.quickDownloads.latestReportDocxRun.runNo} · ${displayDate(
                              overviewData.quickDownloads.latestReportDocxRun.finishedAt
                            )}`
                          : " 暂无可下载批次"}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-md border">
                    <Table className="text-xs">
                      <TableHeader className="bg-muted/40">
                        <TableRow>
                          <TableHead className="px-3 py-2">学号</TableHead>
                          <TableHead className="px-3 py-2">姓名</TableHead>
                          <TableHead className="px-3 py-2">学院</TableHead>
                          <TableHead className="px-3 py-2">班级</TableHead>
                          <TableHead className="px-3 py-2">年级</TableHead>
                          <TableHead className="px-3 py-2">月均笔数</TableHead>
                          <TableHead className="px-3 py-2">日均金额</TableHead>
                          <TableHead className="px-3 py-2 text-right">操作</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {overviewData.latestRunCandidates.items.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell className="px-3 py-2 font-mono">
                              {item.student.studentNo}
                            </TableCell>
                            <TableCell className="px-3 py-2">
                              {item.student.name}
                            </TableCell>
                            <TableCell className="px-3 py-2">
                              {item.student.collegeName}
                            </TableCell>
                            <TableCell className="px-3 py-2">
                              {item.student.className}
                            </TableCell>
                            <TableCell className="px-3 py-2">
                              {item.student.grade}
                            </TableCell>
                            <TableCell className="px-3 py-2">
                              {item.avgMonthlyTxnCount}
                            </TableCell>
                            <TableCell className="px-3 py-2">
                              {item.avgDailyAmount}
                            </TableCell>
                            <TableCell className="px-3 py-2 text-right">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={!overviewData.latestRun}
                                onClick={() => {
                                  setOverviewStudentDetail(item);
                                }}
                              >
                                <IconEye data-icon="inline-start" />
                                详情
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                        {overviewData.latestRunCandidates.items.length === 0 ? (
                          <TableRow>
                            <TableCell
                              className="px-3 py-8 text-center text-muted-foreground"
                              colSpan={8}
                            >
                              {overviewData.latestRun
                                ? "当前最新批次暂无匹配学生"
                                : "暂无可查看的执行批次"}
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </TableBody>
                    </Table>
                    <div className="flex items-center justify-between border-t px-3 py-3">
                      <div className="text-xs text-muted-foreground">
                        第 {overviewData.latestRunCandidates.paging.page}/{overviewCandidateTotalPages} 页，共{" "}
                        {overviewData.latestRunCandidates.paging.total} 条
                      </div>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={
                            loadingOverview || overviewData.latestRunCandidates.paging.page <= 1
                          }
                          onClick={() =>
                            void loadOverview(overviewData.latestRunCandidates.paging.page - 1)
                          }
                        >
                          上一页
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={
                            loadingOverview ||
                            overviewData.latestRunCandidates.paging.page >=
                              overviewCandidateTotalPages
                          }
                          onClick={() =>
                            void loadOverview(overviewData.latestRunCandidates.paging.page + 1)
                          }
                        >
                          下一页
                        </Button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          <RunStudentDetailSheet
            open={Boolean(overviewStudentDetail)}
            onOpenChange={(open) => {
              if (!open) {
                setOverviewStudentDetail(null);
              }
            }}
            runId={overviewData?.latestRun?.id ?? null}
            student={
              overviewStudentDetail
                ? {
                    studentNo: overviewStudentDetail.student.studentNo,
                    name: overviewStudentDetail.student.name,
                  }
                : null
            }
            canWriteBusiness={canWriteBusiness}
          />
        </TabsContent>

        <TabsContent value="tasks" className="space-y-4">
          <div className="rounded-xl border bg-card shadow-sm">
            <div className="border-b p-4 sm:p-5">
              <div className="mb-4 flex items-center gap-2">
                <IconFilter className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">统计任务管理</span>
                <Badge variant="secondary" className="ml-2 text-xs">
                  共 {tasks.length} 条
                </Badge>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ml-auto"
                  onClick={() => {
                    void Promise.all([loadTasks(), loadRuns(), loadTaskDateRange()]);
                  }}
                  disabled={loadingTasks}
                >
                  <IconRefresh data-icon="inline-start" />
                  刷新
                </Button>
              </div>

              <form
                id="task-create-form"
                className="space-y-3 rounded-lg border p-3"
                onSubmit={handleCreateTask}
              >
                <div className="flex flex-wrap items-end gap-2">
                  <div className="w-full max-w-[220px]">
                    <Label
                      htmlFor="taskName"
                      className="mb-1 block text-[11px] text-muted-foreground"
                    >
                      任务名称
                    </Label>
                    <Input
                      id="taskName"
                      required
                      value={taskForm.taskName}
                      className={`${compactControlClassName} w-full`}
                      onChange={(event) =>
                        setTaskForm((prev) => ({ ...prev, taskName: event.target.value }))
                      }
                      placeholder="例如：2026-03 月度识别任务"
                    />
                  </div>

                  <div className="w-[220px]">
                    <Label htmlFor="ruleId" className="mb-1 block text-[11px] text-muted-foreground">
                      规则
                    </Label>
                    <Select
                      value={taskForm.ruleId}
                      disabled={selectableTaskRules.length <= 1}
                      onValueChange={(value) =>
                        setTaskForm((prev) => ({ ...prev, ruleId: value || "" }))
                      }
                    >
                      <SelectTrigger id="ruleId" className={`${compactSelectTriggerClassName} w-full`}>
                        <span className="truncate text-left">{selectedTaskRuleOptionLabel}</span>
                      </SelectTrigger>
                      <SelectContent {...compactSelectContentProps}>
                        {selectableTaskRules.length === 0 ? (
                          <SelectItem value="__no_active_rule" disabled>
                            暂无可用启用规则
                          </SelectItem>
                        ) : (
                          selectableTaskRules.map((rule) => (
                            <SelectItem key={rule.id} value={rule.id}>
                              {rule.isDefault ? `${rule.name}（默认）` : rule.name}
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="w-[124px]">
                    <Label
                      htmlFor="studentScopeType"
                      className="mb-1 block text-[11px] text-muted-foreground"
                    >
                      学生范围
                    </Label>
                    <Select
                      value={taskForm.studentScopeType}
                      onValueChange={(value) =>
                        setTaskForm((prev) => ({
                          ...prev,
                          studentScopeType: value === "GRADE" ? "GRADE" : "ALL",
                          studentScopeGrade: value === "GRADE" ? prev.studentScopeGrade : "",
                        }))
                      }
                    >
                      <SelectTrigger
                        id="studentScopeType"
                        className={`${compactSelectTriggerClassName} w-full`}
                      >
                        <span className="truncate text-left">
                          {taskScopeTypeLabelMap[taskForm.studentScopeType]}
                        </span>
                      </SelectTrigger>
                      <SelectContent {...compactSelectContentProps}>
                        <SelectItem value="ALL">全部</SelectItem>
                        <SelectItem value="GRADE">按年级</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="w-[124px]">
                    <Label
                      htmlFor="studentScopeGrade"
                      className="mb-1 block text-[11px] text-muted-foreground"
                    >
                      年级
                    </Label>
                    <Select
                      value={taskForm.studentScopeGrade}
                      disabled={taskForm.studentScopeType !== "GRADE"}
                      onValueChange={(value) =>
                        setTaskForm((prev) => ({ ...prev, studentScopeGrade: value || "" }))
                      }
                    >
                      <SelectTrigger
                        id="studentScopeGrade"
                        className={`${compactSelectTriggerClassName} w-full`}
                      >
                        <SelectValue placeholder="选择年级" />
                      </SelectTrigger>
                      <SelectContent {...compactSelectContentProps}>
                        {taskScopeGradeOptions.length === 0 ? (
                          <SelectItem value="__no_grade" disabled>
                            暂无年级
                          </SelectItem>
                        ) : (
                          taskScopeGradeOptions.map((grade) => (
                            <SelectItem key={grade} value={grade}>
                              {grade}级
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="w-[172px]">
                    <Label
                      htmlFor="taskStartDate"
                      className="mb-1 block text-[11px] text-muted-foreground"
                    >
                      开始日期
                    </Label>
                    <Popover>
                      <PopoverTrigger
                        render={
                          <Button
                            id="taskStartDate"
                            type="button"
                            variant="outline"
                            className={cn(
                              "h-9 w-full justify-start text-left font-normal",
                              !selectedTaskStartDate && "text-muted-foreground"
                            )}
                          />
                        }
                      >
                        <IconCalendar data-icon="inline-start" />
                        {selectedTaskStartDate
                          ? format(selectedTaskStartDate, "yyyy-MM-dd")
                          : "选择开始日期"}
                      </PopoverTrigger>
                      <PopoverContent align="start" className="w-auto p-0">
                        <Calendar
                          mode="single"
                          selected={selectedTaskStartDate}
                          captionLayout="dropdown"
                          disabled={(date) => {
                            const dateValue = format(date, "yyyy-MM-dd");
                            if (
                              taskDateRange &&
                              (dateValue < taskDateRange.startDate ||
                                dateValue > taskDateRange.endDate)
                            ) {
                              return true;
                            }
                            if (taskForm.endDate && dateValue > taskForm.endDate) {
                              return true;
                            }
                            return false;
                          }}
                          onSelect={(date) => {
                            const nextStartDate = date ? format(date, "yyyy-MM-dd") : "";
                            setTaskForm((prev) => {
                              if (!nextStartDate) {
                                return {
                                  ...prev,
                                  startDate: "",
                                };
                              }
                              const nextEndDate =
                                prev.endDate && prev.endDate < nextStartDate
                                  ? nextStartDate
                                  : prev.endDate;
                              return {
                                ...prev,
                                startDate: nextStartDate,
                                endDate: nextEndDate,
                              };
                            });
                          }}
                        />
                      </PopoverContent>
                    </Popover>
                  </div>

                  <div className="w-[172px]">
                    <Label
                      htmlFor="taskEndDate"
                      className="mb-1 block text-[11px] text-muted-foreground"
                    >
                      结束日期
                    </Label>
                    <Popover>
                      <PopoverTrigger
                        render={
                          <Button
                            id="taskEndDate"
                            type="button"
                            variant="outline"
                            className={cn(
                              "h-9 w-full justify-start text-left font-normal",
                              !selectedTaskEndDate && "text-muted-foreground"
                            )}
                          />
                        }
                      >
                        <IconCalendar data-icon="inline-start" />
                        {selectedTaskEndDate
                          ? format(selectedTaskEndDate, "yyyy-MM-dd")
                          : "选择结束日期"}
                      </PopoverTrigger>
                      <PopoverContent align="start" className="w-auto p-0">
                        <Calendar
                          mode="single"
                          selected={selectedTaskEndDate}
                          captionLayout="dropdown"
                          disabled={(date) => {
                            const dateValue = format(date, "yyyy-MM-dd");
                            if (
                              taskDateRange &&
                              (dateValue < taskDateRange.startDate ||
                                dateValue > taskDateRange.endDate)
                            ) {
                              return true;
                            }
                            if (taskForm.startDate && dateValue < taskForm.startDate) {
                              return true;
                            }
                            return false;
                          }}
                          onSelect={(date) =>
                            setTaskForm((prev) => ({
                              ...prev,
                              endDate: date ? format(date, "yyyy-MM-dd") : "",
                            }))
                          }
                        />
                      </PopoverContent>
                    </Popover>
                  </div>

                  <div className="w-[112px]">
                    <Label className="mb-1 block text-[11px] text-transparent select-none">操作</Label>
                    <Button
                      type="submit"
                      className={`${compactControlClassName} w-full`}
                      disabled={creatingTask}
                    >
                      {creatingTask ? (
                        <>
                          <IconLoader2 data-icon="inline-start" className="animate-spin" />
                          新增中...
                        </>
                      ) : (
                        "新增任务"
                      )}
                    </Button>
                  </div>
                </div>

                <div className="grid gap-3 xl:grid-cols-3">
                  <div className="rounded-lg border bg-muted/30 p-4 text-xs xl:col-span-2">
                    <div className="mb-3 flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                      <span className="text-sm font-medium text-foreground">规则条件</span>
                    </div>
                    {selectedTaskRule?.conditions?.length ? (
                      <div className="flex flex-wrap gap-2">
                        {selectedTaskRule.conditions.map((condition, index) => (
                          <Badge
                            key={condition.id}
                            variant="outline"
                            className="bg-background px-3 py-1.5 font-mono text-xs font-normal text-foreground"
                          >
                            {ruleMetricLabel(condition.metricKey)} {condition.operator} {condition.thresholdValue}
                            {index < selectedTaskRule.conditions.length - 1 ? (
                              <span className="ml-2 text-muted-foreground">且</span>
                            ) : null}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground">请选择规则后查看条件</div>
                    )}
                    <div className="mt-3">
                      <div className="mb-2 flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                        <span className="text-sm font-medium text-foreground">原始数据区间</span>
                      </div>
                      {loadingTaskDateRange ? (
                        <div className="text-xs text-muted-foreground">加载中...</div>
                      ) : taskDateRange ? (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <Badge
                            variant="outline"
                            className="bg-background px-3 py-1.5 font-mono text-xs font-normal text-foreground"
                          >
                            {taskDateRange.startDate}
                          </Badge>
                          <span className="text-muted-foreground">至</span>
                          <Badge
                            variant="outline"
                            className="bg-background px-3 py-1.5 font-mono text-xs font-normal text-foreground"
                          >
                            {taskDateRange.endDate}
                          </Badge>
                        </div>
                      ) : (
                        <div className="text-xs text-muted-foreground">暂无可用交易数据</div>
                      )}
                    </div>

                  </div>

                  <div className="rounded-lg border bg-muted/30 p-4">
                    <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <IconUsers className="h-4 w-4" />
                          <span>覆盖学生数</span>
                        </div>
                        <span className="text-lg font-semibold tabular-nums text-foreground">
                        {loadingTaskScopeCount ? "计算中..." : taskScopeStudentCount ?? "-"}
                      </span>
                    </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <IconCalendar className="h-4 w-4" />
                          <span>区间天数</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-semibold tabular-nums text-foreground">
                            {taskWindowDays}
                          </span>
                          {taskWindowDays > 0 ? (
                            isTaskWindowValid ? (
                              <Badge
                                variant="outline"
                                className="border-emerald-200 bg-emerald-50 text-emerald-700"
                              >
                                有效
                              </Badge>
                            ) : (
                              <Badge variant="destructive">需 &gt; 30 天</Badge>
                            )
                          ) : null}
                        </div>
                      </div>

                      <div className="rounded-md bg-background p-2.5 text-xs text-muted-foreground">
                        {selectableTaskRules.length === 1 ? (
                          <p>当前仅 1 条可用规则，已自动锁定默认规则。</p>
                        ) : (
                          <p>当前存在多条规则，可按任务选择适用规则。</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </form>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      任务名称
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      规则
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      学生范围
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      统计周期
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      运行次数
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      状态
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tasks.map((task) => {
                    const taskNameDraft = taskNameDrafts[task.id] ?? task.taskName;
                    const taskNameChanged = taskNameDraft.trim() !== task.taskName;
                    return (
                    <tr key={task.id} className="transition-colors hover:bg-muted/50">
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm font-medium text-foreground">
                        <Input
                          value={taskNameDraft}
                          className="h-8 w-[220px]"
                          disabled={
                            deletingTaskId === task.id ||
                            updatingTaskNameId === task.id ||
                            updatingTaskId === task.id
                          }
                          onChange={(event) =>
                            setTaskNameDrafts((prev) => ({
                              ...prev,
                              [task.id]: event.target.value,
                            }))
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void handleUpdateTaskName(task);
                            }
                          }}
                        />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        {(() => {
                          const taskRuleId = task.rule?.id;
                          const taskRuleName = task.rule?.name?.trim();
                          if (taskRuleId && taskRuleNameById[taskRuleId]) {
                            return taskRuleNameById[taskRuleId];
                          }
                          if (taskRuleName && taskRuleNameById[taskRuleName]) {
                            return taskRuleNameById[taskRuleName];
                          }
                          if (taskRuleName && taskRuleName !== taskRuleId) {
                            return taskRuleName;
                          }
                          return "未知规则";
                        })()}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        {taskStudentScopeText(task)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        {task.startDate.slice(0, 10)} ~ {task.endDate.slice(0, 10)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        {task._count?.runs ?? 0}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm">
                        <Badge variant="outline" className={taskStatusBadgeClass(task.status)}>
                          {taskStatusLabelMap[task.status]}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <div
                          data-slot="button-group"
                          className="inline-flex items-center overflow-hidden rounded-lg border border-border/70"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-none"
                            disabled={
                              deletingTaskId === task.id ||
                              updatingTaskId === task.id ||
                              updatingTaskNameId === task.id ||
                              !taskNameChanged
                            }
                            onClick={() => void handleUpdateTaskName(task)}
                          >
                            {updatingTaskNameId === task.id ? (
                              <IconLoader2 data-icon="inline-start" className="animate-spin" />
                            ) : null}
                            {updatingTaskNameId === task.id ? "保存中" : "保存名"}
                          </Button>
                          <span className="h-3.5 w-px bg-border/80" />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-none"
                            disabled={
                              updatingTaskId === task.id ||
                              deletingTaskId === task.id ||
                              updatingTaskNameId === task.id
                            }
                            onClick={() => void handleUpdateTaskStatus(task)}
                          >
                            {updatingTaskId === task.id ? (
                              <IconLoader2 data-icon="inline-start" className="animate-spin" />
                            ) : task.status === "ENABLED" ? (
                              <IconPlayerPause data-icon="inline-start" />
                            ) : (
                              <IconPlayerPlay data-icon="inline-start" />
                            )}
                            {updatingTaskId === task.id
                              ? "处理中"
                              : task.status === "ENABLED"
                              ? "停用"
                              : "启用"}
                          </Button>
                          <span className="h-3.5 w-px bg-border/80" />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-none"
                            onClick={() => void handleRunTask(task.id)}
                            disabled={
                              runningTaskId === task.id ||
                              task.status !== "ENABLED" ||
                              deletingTaskId === task.id ||
                              updatingTaskNameId === task.id
                            }
                          >
                            {runningTaskId === task.id ? (
                              <IconLoader2 data-icon="inline-start" className="animate-spin" />
                            ) : (
                              <IconPlayerPlay data-icon="inline-start" />
                            )}
                            执行
                          </Button>
                          <span className="h-3.5 w-px bg-border/80" />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-none text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => handleDeleteTask(task)}
                            disabled={
                              deletingTaskId === task.id ||
                              runningTaskId === task.id ||
                              updatingTaskNameId === task.id
                            }
                          >
                            {deletingTaskId === task.id ? (
                              <IconLoader2 data-icon="inline-start" className="animate-spin" />
                            ) : (
                              <IconTrash data-icon="inline-start" />
                            )}
                            {deletingTaskId === task.id ? "删除中" : "删除"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {tasks.length === 0 ? (
                    <tr>
                      <td className="px-4 py-16 text-center text-sm text-muted-foreground" colSpan={7}>
                        {loadingTasks ? "加载任务中..." : "暂无任务数据"}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          <AlertDialog
            open={Boolean(taskDeleteTarget)}
            onOpenChange={(open) => {
              if (!open && !deletingTaskId) {
                setTaskDeleteTarget(null);
              }
            }}
          >
            <AlertDialogContent size="sm">
              <AlertDialogHeader>
                <AlertDialogTitle>确认删除任务？</AlertDialogTitle>
                <AlertDialogDescription>
                  将删除任务“{taskDeleteTarget?.taskName ?? "-"}”，并清空其关联执行批次记录。
                  此操作不可恢复。
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={Boolean(deletingTaskId)}>
                  取消
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={!taskDeleteTarget || Boolean(deletingTaskId)}
                  onClick={() => void handleConfirmDeleteTask()}
                >
                  {deletingTaskId ? "删除中..." : "确认删除"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </TabsContent>

        <TabsContent value="runs" className="space-y-4">
          <div className="rounded-xl border bg-card shadow-sm">
            <div className="border-b p-4 sm:p-5">
              <div className="mb-4 flex items-center gap-2">
                <IconFilter className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">执行批次列表</span>
                <Badge variant="secondary" className="ml-2 text-xs">
                  共 {runs.length} 条
                </Badge>
                {hasRunFilters ? (
                  <Badge variant="outline" className="text-xs">
                    已筛选
                  </Badge>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ml-auto"
                  onClick={() => void loadRuns()}
                  disabled={loadingRuns}
                >
                  <IconRefresh data-icon="inline-start" />
                  刷新
                </Button>
              </div>

              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void loadRuns();
                }}
              >
                <div className="w-full sm:w-[150px]">
                  <Label
                    htmlFor="runStatusFilter"
                    className="mb-1 block text-[11px] text-muted-foreground"
                  >
                    状态
                  </Label>
                  <Select
                    value={runFilters.status}
                    onValueChange={(value) =>
                      setRunFilters((prev) => ({
                        ...prev,
                        status: value || "all",
                      }))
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

                <div className="w-full sm:w-[280px]">
                  <Label
                    htmlFor="runTaskFilter"
                    className="mb-1 block text-[11px] text-muted-foreground"
                  >
                    任务
                  </Label>
                  <Select
                    value={runFilters.taskId}
                    onValueChange={(value) =>
                      setRunFilters((prev) => ({
                        ...prev,
                        taskId: value || "all",
                      }))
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

                <Button
                  type="submit"
                  variant="outline"
                  className={compactControlClassName}
                  disabled={loadingRuns}
                >
                  <IconSearch data-icon="inline-start" />
                  查询批次
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={compactControlClassName}
                  onClick={() => {
                    setRunFilters({ status: "all", taskId: "all" });
                    setTimeout(() => {
                      void loadRuns();
                    }, 0);
                  }}
                  disabled={loadingRuns && !hasRunFilters}
                >
                  <IconRefresh data-icon="inline-start" />
                  重置
                </Button>
              </form>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-[980px] w-full">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      批次号
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      任务
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      状态
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      匹配学生数
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      触发人
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      结束时间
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
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        {run.candidateCount ?? 0}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-muted-foreground">
                        {run.triggeredBy || "-"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-muted-foreground">
                        {displayDate(run.finishedAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleLoadRunDetail(run.id)}
                        >
                          查看详情
                        </Button>
                      </td>
                    </tr>
                  ))}

                  {runs.length === 0 ? (
                    <tr>
                      <td className="px-4 py-16 text-center text-sm text-muted-foreground" colSpan={7}>
                        {loadingRuns ? "加载批次中..." : "暂无批次数据"}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border bg-card shadow-sm">
            <div className="border-b p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-medium text-foreground">运行详情与结果</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    触发任务后自动加载本次批次，或手动输入批次 ID 查询。
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    placeholder="输入 runId"
                    className={`${compactControlClassName} w-40`}
                    value={activeRunId ?? ""}
                    onChange={(event) => setActiveRunId(event.target.value)}
                  />
                  <Button
                    variant="outline"
                    className={compactControlClassName}
                    onClick={() =>
                      activeRunId ? void handleLoadRunDetail(activeRunId) : undefined
                    }
                    disabled={!activeRunId || loadingRun}
                  >
                    <IconSearch data-icon="inline-start" />
                    查询
                  </Button>
                </div>
              </div>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              <div className="grid gap-3 md:grid-cols-4">
                <div className="rounded-md border p-3">
                  <div className="text-muted-foreground">批次号</div>
                  <div className="mt-1 font-medium">{activeRun?.runNo || "-"}</div>
                </div>
                <div className="rounded-md border p-3">
                  <div className="text-muted-foreground">状态</div>
                  <div className="mt-1">
                    {activeRun ? (
                      <Badge variant="outline" className={runStatusBadgeClass(activeRun.status)}>
                        {runStatusLabelMap[activeRun.status]}
                      </Badge>
                    ) : (
                      "-"
                    )}
                  </div>
                </div>
                <div className="rounded-md border p-3">
                  <div className="text-muted-foreground">匹配学生数</div>
                  <div className="mt-1 font-medium">
                    {activeRun?.candidateCount ?? 0}
                  </div>
                </div>
                <div className="rounded-md border p-3">
                  <div className="text-muted-foreground">参与计算学生数</div>
                  <div className="mt-1 font-medium">{activeRun ? activeRun._count.results : "-"}</div>
                </div>
              </div>

              <div className="rounded-md border p-3 text-xs text-muted-foreground">
                <div>开始时间: {displayDate(activeRun?.startedAt)}</div>
                <div>结束时间: {displayDate(activeRun?.finishedAt)}</div>
                <div>数据水位: {displayDate(activeRun?.dataWatermark)}</div>
                {activeRun?.errorMessage ? <div>错误信息: {activeRun.errorMessage}</div> : null}
              </div>

              <div className="space-y-3 rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-medium">候选名单导出</div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!activeRunId || creatingExportType === "CANDIDATE_LIST"}
                      onClick={() => void handleCreateExport("CANDIDATE_LIST")}
                    >
                      {creatingExportType === "CANDIDATE_LIST" ? "生成中..." : "导出候选名单"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!activeRunId || loadingExports}
                      onClick={() => void loadExportJobs(activeRunId)}
                    >
                      <IconRefresh />
                      刷新导出
                    </Button>
                  </div>
                </div>

                <div className="rounded-md border">
                  <Table className="text-xs">
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="px-3 py-2">状态</TableHead>
                        <TableHead className="px-3 py-2">创建人</TableHead>
                        <TableHead className="px-3 py-2">完成时间</TableHead>
                        <TableHead className="px-3 py-2 text-right">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {exportJobs.map((job) => (
                        <TableRow key={job.id}>
                          <TableCell className="px-3 py-2">
                            <Badge variant={job.status === "SUCCESS" ? "default" : "outline"}>
                              {job.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="px-3 py-2">{job.requestedBy}</TableCell>
                          <TableCell className="px-3 py-2">{displayDate(job.finishedAt)}</TableCell>
                          <TableCell className="px-3 py-2 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={job.status !== "SUCCESS"}
                              onClick={() => handleDownloadExport(job.id)}
                            >
                              下载
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                      {exportJobs.length === 0 ? (
                        <TableRow>
                          <TableCell className="px-3 py-6 text-center text-muted-foreground" colSpan={4}>
                            {!activeRunId
                              ? "请先选择批次"
                              : loadingExports
                              ? "导出任务加载中..."
                              : "暂无候选名单导出任务"}
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div className="space-y-3 rounded-md border p-3">
                <form className="grid gap-3 md:grid-cols-4" onSubmit={handleSearchResults}>
                  <div className="space-y-1">
                    <Label htmlFor="candidateFilter">候选状态</Label>
                    <Select
                      value={resultFilters.isCandidate}
                      onValueChange={(value) =>
                        setResultFilters((prev) => ({
                          ...prev,
                          isCandidate: value || "true",
                        }))
                      }
                    >
                      <SelectTrigger id="candidateFilter" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="true">仅候选</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="collegeCodeFilter">学院编码</Label>
                    <Input
                      id="collegeCodeFilter"
                      value={resultFilters.collegeCode}
                      onChange={(event) =>
                        setResultFilters((prev) => ({
                          ...prev,
                          collegeCode: event.target.value,
                        }))
                      }
                      placeholder="例如 CS"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="gradeFilter">年级</Label>
                    <Input
                      id="gradeFilter"
                      value={resultFilters.grade}
                      onChange={(event) =>
                        setResultFilters((prev) => ({
                          ...prev,
                          grade: event.target.value,
                        }))
                      }
                      placeholder="例如 2024"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      type="submit"
                      variant="outline"
                      className="w-full"
                      disabled={!activeRunId}
                    >
                      <IconSearch />
                      查询结果
                    </Button>
                  </div>
                </form>

                <div className="rounded-md border">
                  <Table className="text-xs">
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="px-3 py-2">学号</TableHead>
                        <TableHead className="px-3 py-2">姓名</TableHead>
                        <TableHead className="px-3 py-2">学院</TableHead>
                        <TableHead className="px-3 py-2">年级</TableHead>
                        <TableHead className="px-3 py-2">月均笔数</TableHead>
                        <TableHead className="px-3 py-2">日均金额</TableHead>
                        <TableHead className="px-3 py-2">候选</TableHead>
                        <TableHead className="px-3 py-2">命中原因</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {results.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell className="px-3 py-2">{item.student.studentNo}</TableCell>
                          <TableCell className="px-3 py-2">{item.student.name}</TableCell>
                          <TableCell className="px-3 py-2">{item.student.collegeName}</TableCell>
                          <TableCell className="px-3 py-2">{item.student.grade}</TableCell>
                          <TableCell className="px-3 py-2">{item.avgMonthlyTxnCount}</TableCell>
                          <TableCell className="px-3 py-2">{item.avgDailyAmount}</TableCell>
                          <TableCell className="px-3 py-2">
                            <Badge variant={item.isCandidate ? "default" : "outline"}>
                              {item.isCandidate ? "是" : "否"}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-[360px] px-3 py-2 align-top">
                            <div className="space-y-1">
                              <div>{item.selectionReason?.summary || "-"}</div>
                              {item.selectionReason?.highlights?.[0] ? (
                                <div className="text-muted-foreground">
                                  {item.selectionReason.highlights[0]}
                                </div>
                              ) : null}
                              {item.analysisSignals ? (
                                <div className="text-muted-foreground">
                                  单日峰值笔数: {item.analysisSignals.maxDailyTxnCount}
                                </div>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                      {results.length === 0 ? (
                        <TableRow>
                          <TableCell className="px-3 py-8 text-center text-muted-foreground" colSpan={8}>
                            {!activeRunId
                              ? "请先执行任务或输入 runId 查询"
                              : loadingResults
                              ? "加载结果中..."
                              : resultFilters.isCandidate === "true"
                              ? "当前批次无候选学生"
                              : "当前条件下无结果"}
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex items-center justify-between">
                  <div className="text-xs text-muted-foreground">
                    第 {resultPaging.page}/{totalPages} 页，共 {resultPaging.total} 条
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!activeRunId || resultPaging.page <= 1 || loadingResults}
                      onClick={() =>
                        activeRunId
                          ? void loadResults(activeRunId, resultPaging.page - 1)
                          : undefined
                      }
                    >
                      上一页
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!activeRunId || resultPaging.page >= totalPages || loadingResults}
                      onClick={() =>
                        activeRunId
                          ? void loadResults(activeRunId, resultPaging.page + 1)
                          : undefined
                      }
                    >
                      下一页
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="users" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle>用户与角色管理</CardTitle>
                  <CardDescription>
                    仅管理员可见，用于配置系统用户的主角色权限。
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadUsers()}
                  disabled={!canAdminRead || loadingUsers}
                >
                  <IconRefresh />
                  刷新
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {!canAdminRead ? (
                <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
                  当前账号没有管理查看权限，无法访问用户管理模块。
                </div>
              ) : (
                <div className="rounded-md border">
                  <Table className="text-xs">
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="px-3 py-2">姓名</TableHead>
                        <TableHead className="px-3 py-2">邮箱</TableHead>
                        <TableHead className="px-3 py-2">当前角色</TableHead>
                        <TableHead className="px-3 py-2">登录验证</TableHead>
                        <TableHead className="px-3 py-2">创建时间</TableHead>
                        <TableHead className="px-3 py-2 text-right">角色调整</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {users.map((user) => {
                        const currentRole = user.roles[0]?.code;
                        const draftRole =
                          userRoleDrafts[user.id] ||
                          normalizeRoleCodeForEditor(currentRole);

                        return (
                          <TableRow key={user.id}>
                            <TableCell className="px-3 py-2">{user.name}</TableCell>
                            <TableCell className="px-3 py-2">{user.email}</TableCell>
                            <TableCell className="px-3 py-2">
                              <Badge variant="outline">{roleLabel(currentRole)}</Badge>
                            </TableCell>
                            <TableCell className="px-3 py-2">
                              <Badge variant={user.emailVerified ? "default" : "outline"}>
                                {user.emailVerified ? "已验证" : "未验证"}
                              </Badge>
                            </TableCell>
                            <TableCell className="px-3 py-2">{displayDate(user.createdAt)}</TableCell>
                            <TableCell className="px-3 py-2">
                              <div className="flex items-center justify-end gap-2">
                                <Select
                                  value={draftRole}
                                  onValueChange={(value) =>
                                    setUserRoleDrafts((prev) => ({
                                      ...prev,
                                      [user.id]: (value || "SCHOOL_ADMIN") as RoleCode,
                                    }))
                                  }
                                >
                                  <SelectTrigger className="w-40">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {roleOptions.map((role) => (
                                      <SelectItem key={role.code} value={role.code}>
                                        {role.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={updatingUserId === user.id}
                                  onClick={() => void handleUpdateUserRole(user.id)}
                                >
                                  {updatingUserId === user.id ? "保存中" : "保存"}
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                      {users.length === 0 ? (
                        <TableRow>
                          <TableCell className="px-3 py-8 text-center text-muted-foreground" colSpan={6}>
                            {loadingUsers ? "加载用户中..." : "暂无用户数据"}
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="api" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>对外接口文档</CardTitle>
              <CardDescription>
                这里主要提供对外 API 的文档说明与调用方式示例，统一使用 <code>/api/open/v1</code> 命名空间。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              {!canViewOpenApiDocs ? (
                <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
                  当前账号暂无查看对外接口文档的权限，请联系管理员。
                </div>
              ) : (
                <>
                  <div className="rounded-md border p-4">
                    <div className="text-sm font-medium">鉴权方式（PAT）</div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Input
                        value={openApiTokenInput}
                        onChange={(event) => setOpenApiTokenInput(event.target.value)}
                        placeholder="粘贴测试 Token（留空则使用 pat_xxx 占位）"
                        className="h-9 min-w-72 flex-1 border-border/80"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleCopyAllOpenApiCurl()}
                        disabled={copyingAllCurl}
                      >
                        <IconCopy data-icon="inline-start" />
                        {copyingAllCurl ? "复制中..." : "复制全部命令"}
                      </Button>
                    </div>
                    <div className="mt-2 rounded-md bg-muted/50 p-3 font-mono text-[11px] leading-relaxed text-muted-foreground">
                      {buildOpenApiCurlCommand(
                        openApiBaseUrl,
                        "/api/open/v1/runs?page=1&pageSize=14",
                        resolveOpenApiToken(openApiTokenInput)
                      )}
                    </div>
                    <div className="mt-2 text-muted-foreground">
                      PAT 由管理员在 <code>/api/admin/api-tokens</code> 创建并分配给目标用户。可在“系统配置 / 密钥管理”里随时复制 Token。
                    </div>
                  </div>

                  <div className="rounded-md border px-4">
                    <Accordion type="multiple" className="w-full">
                      {openApiEndpointDocs.map((doc) => {
                        const token = resolveOpenApiToken(openApiTokenInput);
                        const runId = resolveOpenApiRunId(openApiRunIdInput);
                        const needsRunId =
                          doc.key === "candidate-export" || doc.key === "ai-report-docx";
                        const curlCommand = buildOpenApiDocCurlCommand(
                          doc,
                          openApiBaseUrl,
                          token,
                          runId
                        );

                        return (
                          <AccordionItem key={doc.key} value={doc.key}>
                            <AccordionTrigger className="hover:no-underline">
                              <div className="flex flex-wrap items-center gap-2 text-left">
                                <Badge variant="outline">{doc.method}</Badge>
                                <code className="text-xs">{doc.path}</code>
                                <Badge variant="secondary">
                                  {openApiScopeLabelMap[doc.scope]}
                                </Badge>
                              </div>
                            </AccordionTrigger>
                            <AccordionContent>
                              <div className="space-y-3">
                                <div className="text-muted-foreground">{doc.description}</div>
                                {needsRunId ? (
                                  <div className="space-y-2">
                                    <Label className="text-[11px] text-muted-foreground">
                                      下载接口 runId
                                    </Label>
                                    <Input
                                      value={openApiRunIdInput}
                                      onChange={(event) => setOpenApiRunIdInput(event.target.value)}
                                      placeholder="填入 runId（不填则使用 <runId> 占位）"
                                      className="h-9 border-border/80 text-xs"
                                    />
                                  </div>
                                ) : null}
                                {doc.queryDescription ? (
                                  <div className="text-muted-foreground">
                                    查询参数：<code>{doc.queryDescription}</code>
                                  </div>
                                ) : null}
                                {doc.key === "candidate-export" ? (
                                  <div className="rounded-md bg-muted/50 p-3">
                                    <div className="mb-2 text-[11px] text-muted-foreground">
                                      先查询可用批次，拿到 <code>runId</code>
                                    </div>
                                    <div className="font-mono text-[11px] leading-relaxed text-muted-foreground break-all">
                                      {buildOpenApiRunsLookupCurlCommand(openApiBaseUrl, token)}
                                    </div>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="mt-2"
                                      onClick={() =>
                                        void handleCopyOpenApiQuickCommand(
                                          "quick-list-runs",
                                          buildOpenApiRunsLookupCurlCommand(openApiBaseUrl, token)
                                        )
                                      }
                                      disabled={copyingQuickCommandKey === "quick-list-runs"}
                                    >
                                      <IconCopy data-icon="inline-start" />
                                      {copyingQuickCommandKey === "quick-list-runs"
                                        ? "复制中..."
                                        : "复制 runId 查询命令"}
                                    </Button>
                                  </div>
                                ) : null}
                                <div className="rounded-md bg-muted/50 p-3 font-mono text-[11px] leading-relaxed text-muted-foreground break-all">
                                  {curlCommand}
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void handleCopyOpenApiCurl(doc)}
                                  disabled={copyingCurlKey === doc.key}
                                >
                                  <IconCopy data-icon="inline-start" />
                                  {copyingCurlKey === doc.key ? "复制中..." : "复制 curl"}
                                </Button>
                              </div>
                            </AccordionContent>
                          </AccordionItem>
                        );
                      })}
                    </Accordion>
                  </div>

                  <div className="rounded-md border border-dashed p-4 text-muted-foreground">
                    对外接口不支持任务创建、任务运行、规则修改、用户管理、系统配置写入。下载格式固定为：候选名单 CSV、总结报告 DOCX。
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="settings" className="space-y-4">
          {!canAdminRead ? (
            <Card>
              <CardContent className="pt-6">
                <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
                  当前账号没有管理查看权限，无法访问系统配置模块。
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle>识别规则配置</CardTitle>
                      <CardDescription>
                        支持调整默认规则 V1，也可新增命名规则用于任务绑定。
                      </CardDescription>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={loadingRules}
                      onClick={() => void loadRules()}
                    >
                      <IconRefresh />
                      刷新规则
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-6">
                  <form className="space-y-4 rounded-md border p-4" onSubmit={handleCreateRule}>
                    <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
                      <div className="space-y-1">
                        <Label htmlFor="newRuleName">新规则名称</Label>
                        <Input
                          id="newRuleName"
                          placeholder="例如：低消费识别规则V2"
                          value={newRuleDraft.name}
                          onChange={(event) =>
                            setNewRuleDraft((prev) => ({
                              ...prev,
                              name: event.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="newRuleStatus">状态</Label>
                        <Select
                          value={newRuleDraft.status}
                          onValueChange={(value) =>
                            setNewRuleDraft((prev) => ({
                              ...prev,
                              status: value === "INACTIVE" ? "INACTIVE" : "ACTIVE",
                            }))
                          }
                        >
                          <SelectTrigger id="newRuleStatus" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="ACTIVE">ACTIVE</SelectItem>
                            <SelectItem value="INACTIVE">INACTIVE</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="text-xs font-medium text-muted-foreground">规则条件</div>
                      {newRuleDraft.conditions.map((condition, index) => (
                        <div
                          key={`new-rule-condition-${index}`}
                          className="grid gap-2 rounded-md border p-3 lg:grid-cols-[2.2fr_1fr_1.2fr_1fr_auto]"
                        >
                          <div className="space-y-1">
                            <Label>指标</Label>
                            <Select
                              value={condition.metricKey}
                              onValueChange={(value) =>
                                handleNewRuleConditionChange(index, "metricKey", value)
                              }
                            >
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {ruleMetricOptions.map((option) => (
                                  <SelectItem key={option.value} value={option.value}>
                                    {option.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label>运算符</Label>
                            <Select
                              value={condition.operator}
                              onValueChange={(value) =>
                                handleNewRuleConditionChange(index, "operator", value)
                              }
                            >
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {ruleOperatorOptions.map((operator) => (
                                  <SelectItem key={operator} value={operator}>
                                    {operator}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label>阈值</Label>
                            <Input
                              inputMode="decimal"
                              placeholder="例如 60"
                              value={condition.thresholdValue}
                              onChange={(event) =>
                                handleNewRuleConditionChange(
                                  index,
                                  "thresholdValue",
                                  event.target.value
                                )
                              }
                            />
                          </div>
                          <div className="space-y-1">
                            <Label>逻辑</Label>
                            <Select
                              value={condition.logicGroup}
                              onValueChange={(value) =>
                                handleNewRuleConditionChange(index, "logicGroup", value)
                              }
                            >
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {ruleLogicOptions.map((logic) => (
                                  <SelectItem key={logic} value={logic}>
                                    {logic}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex items-end">
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => handleRemoveNewRuleCondition(index)}
                            >
                              删除
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="outline" onClick={handleAddNewRuleCondition}>
                        添加条件
                      </Button>
                      <Button type="submit" disabled={creatingRule}>
                        {creatingRule ? (
                          <>
                            <IconLoader2 className="size-3.5 animate-spin" />
                            创建中
                          </>
                        ) : (
                          "新增规则"
                        )}
                      </Button>
                    </div>
                  </form>

                  <div className="space-y-4">
                    {rules.map((rule) => {
                      const draft = ruleDrafts[rule.id];
                      if (!draft) return null;

                      return (
                        <div key={rule.id} className="space-y-4 rounded-md border p-4">
                          <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
                            <div className="space-y-1">
                              <Label htmlFor={`rule-name-${rule.id}`}>规则名称</Label>
                              <Input
                                id={`rule-name-${rule.id}`}
                                value={draft.name}
                                onChange={(event) =>
                                  updateRuleDraft(rule.id, (current) => ({
                                    ...current,
                                    name: event.target.value,
                                  }))
                                }
                              />
                            </div>
                            <div className="space-y-1">
                              <Label htmlFor={`rule-status-${rule.id}`}>状态</Label>
                              <Select
                                value={draft.status}
                                onValueChange={(value) =>
                                  updateRuleDraft(rule.id, (current) => ({
                                    ...current,
                                    status: value === "INACTIVE" ? "INACTIVE" : "ACTIVE",
                                  }))
                                }
                              >
                                <SelectTrigger id={`rule-status-${rule.id}`} className="w-full">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="ACTIVE">ACTIVE</SelectItem>
                                  <SelectItem value="INACTIVE">INACTIVE</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>

                          <div className="space-y-3">
                            <div className="text-xs font-medium text-muted-foreground">
                              条件列表（{draft.conditions.length}）
                            </div>
                            {draft.conditions.map((condition, index) => (
                              <div
                                key={`${rule.id}-condition-${index}`}
                                className="grid gap-2 rounded-md border p-3 lg:grid-cols-[2.2fr_1fr_1.2fr_1fr_auto]"
                              >
                                <div className="space-y-1">
                                  <Label>指标</Label>
                                  <Select
                                    value={condition.metricKey}
                                    onValueChange={(value) =>
                                      handleRuleConditionChange(
                                        rule.id,
                                        index,
                                        "metricKey",
                                        value
                                      )
                                    }
                                  >
                                    <SelectTrigger className="w-full">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {ruleMetricOptions.map((option) => (
                                        <SelectItem key={option.value} value={option.value}>
                                          {option.label}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="space-y-1">
                                  <Label>运算符</Label>
                                  <Select
                                    value={condition.operator}
                                    onValueChange={(value) =>
                                      handleRuleConditionChange(
                                        rule.id,
                                        index,
                                        "operator",
                                        value
                                      )
                                    }
                                  >
                                    <SelectTrigger className="w-full">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {ruleOperatorOptions.map((operator) => (
                                        <SelectItem key={operator} value={operator}>
                                          {operator}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="space-y-1">
                                  <Label>阈值</Label>
                                  <Input
                                    inputMode="decimal"
                                    value={condition.thresholdValue}
                                    onChange={(event) =>
                                      handleRuleConditionChange(
                                        rule.id,
                                        index,
                                        "thresholdValue",
                                        event.target.value
                                      )
                                    }
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label>逻辑</Label>
                                  <Select
                                    value={condition.logicGroup}
                                    onValueChange={(value) =>
                                      handleRuleConditionChange(
                                        rule.id,
                                        index,
                                        "logicGroup",
                                        value
                                      )
                                    }
                                  >
                                    <SelectTrigger className="w-full">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {ruleLogicOptions.map((logic) => (
                                        <SelectItem key={logic} value={logic}>
                                          {logic}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="flex items-end">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => handleRemoveRuleCondition(rule.id, index)}
                                  >
                                    删除
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => handleAddRuleCondition(rule.id)}
                            >
                              添加条件
                            </Button>
                            <Button
                              type="button"
                              disabled={savingRuleId === rule.id}
                              onClick={() => void handleSaveRule(rule.id)}
                            >
                              {savingRuleId === rule.id ? (
                                <>
                                  <IconLoader2 className="size-3.5 animate-spin" />
                                  保存中
                                </>
                              ) : (
                                "保存规则"
                              )}
                            </Button>
                            <Badge variant={draft.status === "ACTIVE" ? "default" : "outline"}>
                              {draft.status}
                            </Badge>
                          </div>
                        </div>
                      );
                    })}
                    {rules.length === 0 ? (
                      <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
                        {loadingRules ? "规则加载中..." : "暂无规则数据"}
                      </div>
                    ) : null}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle>系统运行配置</CardTitle>
                      <CardDescription>用于联调和环境核验。</CardDescription>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={loadingSystemConfig}
                      onClick={() => void loadSystemConfig()}
                    >
                      <IconRefresh />
                      刷新配置
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {!systemConfig ? (
                    <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
                      {loadingSystemConfig ? "配置加载中..." : "暂无配置数据"}
                    </div>
                  ) : (
                    <div className="grid gap-4 xl:grid-cols-2">
                      <div className="space-y-3 rounded-md border p-3 text-xs">
                        <div className="font-medium">运行环境</div>
                        <div>时区: {systemConfig.appTimezone}</div>
                        <div>Node: {systemConfig.runtime.nodeVersion}</div>
                        <div>环境: {systemConfig.runtime.appEnv}</div>
                        <div>Auth URL: {systemConfig.auth.betterAuthUrl || "-"}</div>
                      </div>
                      <div className="space-y-3 rounded-md border p-3 text-xs">
                        <div className="font-medium">交易类型白名单</div>
                        <div className="flex flex-wrap gap-1">
                          {systemConfig.validTxnTypes.map((txnType) => (
                            <Badge key={txnType} variant="outline">
                              {txnType}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="audit" className="space-y-4">
          {!canAdminRead ? (
            <Card>
              <CardContent className="pt-6">
                <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
                  当前账号没有管理查看权限，无法访问审计模块。
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>安全审计日志</CardTitle>
                <CardDescription>查询登录、查询、新增、修改、删除、任务执行和导出行为。</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <form className="grid gap-3 md:grid-cols-4" onSubmit={handleSearchAudit}>
                  <div className="space-y-1">
                    <Label htmlFor="auditAction">动作</Label>
                    <Select
                      value={auditFilters.action}
                      onValueChange={(value) =>
                        setAuditFilters((prev) => ({
                          ...prev,
                          action: value || "all",
                        }))
                      }
                    >
                      <SelectTrigger id="auditAction" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">全部</SelectItem>
                        <SelectItem value="LOGIN">LOGIN</SelectItem>
                        <SelectItem value="QUERY">QUERY</SelectItem>
                        <SelectItem value="CREATE">CREATE</SelectItem>
                        <SelectItem value="UPDATE">UPDATE</SelectItem>
                        <SelectItem value="DELETE">DELETE</SelectItem>
                        <SelectItem value="TASK_RUN">TASK_RUN</SelectItem>
                        <SelectItem value="EXPORT">EXPORT</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="auditUser">用户ID</Label>
                    <Input
                      id="auditUser"
                      value={auditFilters.userId}
                      onChange={(event) =>
                        setAuditFilters((prev) => ({
                          ...prev,
                          userId: event.target.value,
                        }))
                      }
                      placeholder="可选"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="auditKeyword">关键词</Label>
                    <Input
                      id="auditKeyword"
                      value={auditFilters.keyword}
                      onChange={(event) =>
                        setAuditFilters((prev) => ({
                          ...prev,
                          keyword: event.target.value,
                        }))
                      }
                      placeholder="resourceType/resourceId"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <Button type="submit" variant="outline" className="w-full" disabled={loadingAuditLogs}>
                      <IconSearch />
                      查询
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      onClick={() => {
                        setAuditFilters({
                          action: "all",
                          keyword: "",
                          userId: "",
                        });
                        setTimeout(() => {
                          void loadAuditLogs(1);
                        }, 0);
                      }}
                    >
                      <IconRefresh />
                      重置
                    </Button>
                  </div>
                </form>

                <div className="rounded-md border">
                  <Table className="text-xs">
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="px-3 py-2">时间</TableHead>
                        <TableHead className="px-3 py-2">动作</TableHead>
                        <TableHead className="px-3 py-2">用户ID</TableHead>
                        <TableHead className="px-3 py-2">资源</TableHead>
                        <TableHead className="px-3 py-2">资源ID</TableHead>
                        <TableHead className="px-3 py-2">载荷</TableHead>
                        <TableHead className="px-3 py-2">IP</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="px-3 py-2">{displayDate(log.createdAt)}</TableCell>
                          <TableCell className="px-3 py-2">
                            {(() => {
                              const meta = auditActionMeta(log.action);
                              return (
                                <Badge
                                  variant="outline"
                                  className={meta.className}
                                >
                                  {meta.label}
                                </Badge>
                              );
                            })()}
                          </TableCell>
                          <TableCell className="px-3 py-2">{log.userId || "-"}</TableCell>
                          <TableCell className="px-3 py-2">{log.resourceType || "-"}</TableCell>
                          <TableCell className="px-3 py-2">{log.resourceId || "-"}</TableCell>
                          <TableCell className="max-w-[360px] px-3 py-2">
                            <span className="line-clamp-2 break-all text-muted-foreground">
                              {log.requestPayload
                                ? JSON.stringify(log.requestPayload)
                                : "-"}
                            </span>
                          </TableCell>
                          <TableCell className="px-3 py-2">{log.ip || "-"}</TableCell>
                        </TableRow>
                      ))}
                      {auditLogs.length === 0 ? (
                        <TableRow>
                          <TableCell className="px-3 py-8 text-center text-muted-foreground" colSpan={7}>
                            {loadingAuditLogs ? "审计日志加载中..." : "暂无审计数据"}
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex items-center justify-between">
                  <div className="text-xs text-muted-foreground">
                    第 {auditPaging.page}/{auditTotalPages} 页，共 {auditPaging.total} 条
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={auditPaging.page <= 1 || loadingAuditLogs}
                      onClick={() => void loadAuditLogs(auditPaging.page - 1)}
                    >
                      上一页
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={auditPaging.page >= auditTotalPages || loadingAuditLogs}
                      onClick={() => void loadAuditLogs(auditPaging.page + 1)}
                    >
                      下一页
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
