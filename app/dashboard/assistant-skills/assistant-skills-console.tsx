"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  IconAlertTriangle,
  IconChevronDown,
  IconChevronUp,
  IconFilter,
  IconPlayerPlay,
  IconRefresh,
  IconSearch,
} from "@tabler/icons-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ASSISTANT_SKILLS,
  type AssistantSkillCategory,
} from "@/lib/assistant-skills-registry";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type CategoryFilter = "all" | AssistantSkillCategory;

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type AssistantSkillUsageItem = {
  toolName: string;
  totalHits: number;
  hits7d: number;
  lastHitAt: string | null;
  autoHits: number;
  llmToolHits: number;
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

const categoryLabelMap: Record<AssistantSkillCategory, string> = {
  tool: "工具函数",
  inference: "推断函数",
  session: "会话能力",
};

const categoryBadgeClassMap: Record<AssistantSkillCategory, string> = {
  tool: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  inference:
    "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  session:
    "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300",
};

function includesKeyword(source: string, keyword: string) {
  if (!keyword.trim()) {
    return true;
  }
  return source.toLowerCase().includes(keyword.toLowerCase());
}

const ISSUE_INTENT = "意图识别出的问题";
const ISSUE_INFERENCE = "推断函数出的问题";
const ISSUE_TOOL = "工具函数出的问题";

type SmokeCase = {
  id: string;
  prompt: string;
  pathname: string;
  expectedTools: string[];
  expectedInput?: (input: unknown) => boolean;
  validateOutput?: (output: unknown) => boolean;
};

type SmokeCaseResult = {
  id: string;
  prompt: string;
  pass: boolean;
  stage: typeof ISSUE_INTENT | typeof ISSUE_INFERENCE | typeof ISSUE_TOOL | null;
  reason: string | null;
  toolName: string | null;
  finishReason: string | null;
};

type SmokeSummary = {
  total: number;
  passed: number;
  failed: number;
  byStage: Record<typeof ISSUE_INTENT | typeof ISSUE_INFERENCE | typeof ISSUE_TOOL, number>;
  details: SmokeCaseResult[];
};

type SseEventLike = {
  type?: string;
  toolName?: string;
  input?: unknown;
  output?: unknown;
  finishReason?: string;
};

const CHAT_SMOKE_CASES: SmokeCase[] = [
  {
    id: "run-summary",
    prompt: "查看最新批次状态",
    pathname: "/dashboard/runs",
    expectedTools: ["run-summary-card"],
    validateOutput: (output) =>
      Boolean(
        output &&
          typeof output === "object" &&
          (output as { cardType?: unknown }).cardType === "run-summary-card"
      ),
  },
  {
    id: "run-summary-state-progress",
    prompt: "查看批次12的状态和进度",
    pathname: "/dashboard/runs",
    expectedTools: ["run-summary-card"],
  },
  {
    id: "run-candidate-structure",
    prompt: "查看当前批次匹配结构分布",
    pathname: "/dashboard/runs",
    expectedTools: ["run-candidate-structure-card"],
  },
  {
    id: "run-candidate-overview",
    prompt: "查看候选学生总览",
    pathname: "/dashboard/runs",
    expectedTools: ["download-actions-card"],
  },
  {
    id: "run-candidate-structure-explicit",
    prompt: "展示候选学生学院比例分布",
    pathname: "/dashboard/runs",
    expectedTools: ["run-candidate-structure-card"],
  },
  {
    id: "download-actions",
    prompt: "给我下载名单和报告",
    pathname: "/dashboard/runs",
    expectedTools: ["download-actions-card"],
  },
  {
    id: "download-report-preview",
    prompt: "查看总结报告",
    pathname: "/dashboard/runs",
    expectedTools: ["download-actions-card"],
  },
  {
    id: "counselor-overview",
    prompt: "辅导员总数和班级总数是多少",
    pathname: "/dashboard/counselor-classes",
    expectedTools: ["counselor-overview-card"],
  },
  {
    id: "counselor-class-load-top",
    prompt: "带学生数最多的辅导员 Top10",
    pathname: "/dashboard/counselor-classes",
    expectedTools: ["counselor-class-load-top-card"],
  },
  {
    id: "counselor-student-load-top",
    prompt: "带学生人数最多的辅导员 Top10",
    pathname: "/dashboard/counselor-classes",
    expectedTools: ["counselor-student-load-top-card"],
  },
  {
    id: "counselor-college-distribution",
    prompt: "展示各学院辅导员比例分布",
    pathname: "/dashboard/counselor-classes",
    expectedTools: ["counselor-college-distribution-card"],
  },
  {
    id: "transactions-monthly-trend",
    prompt: "展示月度交易笔数和金额趋势",
    pathname: "/dashboard/card-transactions",
    expectedTools: ["transactions-monthly-trend-card"],
  },
  {
    id: "students-overview",
    prompt: "学生总数是多少",
    pathname: "/dashboard/students",
    expectedTools: ["students-overview-card"],
  },
  {
    id: "students-college-distribution",
    prompt: "展示学院比例分布",
    pathname: "/dashboard/students",
    expectedTools: ["students-college-distribution-card"],
  },
  {
    id: "students-grade-distribution",
    prompt: "展示年级分布",
    pathname: "/dashboard/students",
    expectedTools: ["students-grade-distribution-card"],
  },
  {
    id: "students-grade-query",
    prompt: "查看25级学生情况",
    pathname: "/dashboard/students",
    expectedTools: ["students-grade-query-card"],
    expectedInput: (input) =>
      Boolean(
        input &&
          typeof input === "object" &&
          typeof (input as { grade?: unknown }).grade === "string" &&
          (input as { grade: string }).grade.trim().length > 0
      ),
  },
  {
    id: "students-college-query",
    prompt: "查看信息学院学生情况",
    pathname: "/dashboard/students",
    expectedTools: ["students-college-query-card"],
    expectedInput: (input) =>
      Boolean(
        input &&
          typeof input === "object" &&
          typeof (input as { collegeName?: unknown }).collegeName === "string" &&
          (input as { collegeName: string }).collegeName.includes("学院")
      ),
  },
  {
    id: "student-lookup-by-name",
    prompt: "查询王文博的学生详情",
    pathname: "/dashboard/students",
    expectedTools: ["student-lookup-card"],
  },
  {
    id: "student-portrait-by-name",
    prompt: "雷海艺的个人画像",
    pathname: "/dashboard/students",
    expectedTools: ["student-lookup-card"],
    expectedInput: (input) =>
      Boolean(
        input &&
          typeof input === "object" &&
          (input as { studentName?: unknown }).studentName === "雷海艺"
      ),
  },
  {
    id: "student-consumption-needs-confirmation",
    prompt: "查看过去30天消费情况",
    pathname: "/dashboard/students",
    expectedTools: ["student-lookup-card"],
    expectedInput: (input) =>
      Boolean(
        input &&
          typeof input === "object" &&
          (input as { sourceIntent?: unknown }).sourceIntent === "student-consumption-range-card"
      ),
  },
  {
    id: "student-consumption-by-no",
    prompt: "查看学号 2555226 过去30天消费情况",
    pathname: "/dashboard/students",
    expectedTools: ["student-consumption-range-card"],
  },
  {
    id: "student-trend-by-no",
    prompt: "查看学号 2555226 的消费趋势",
    pathname: "/dashboard/students",
    expectedTools: ["student-trend-chart-card"],
  },
  {
    id: "student-trend-needs-confirmation",
    prompt: "查看某位学生的消费趋势",
    pathname: "/dashboard/students",
    expectedTools: ["student-lookup-card"],
    expectedInput: (input) =>
      Boolean(
        input &&
          typeof input === "object" &&
          (input as { sourceIntent?: unknown }).sourceIntent === "student-trend-chart-card"
      ),
  },
];

function parseSseEvents(raw: string) {
  const events: SseEventLike[] = [];
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith("data:")) {
      continue;
    }
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") {
      continue;
    }
    try {
      events.push(JSON.parse(payload) as SseEventLike);
    } catch {
      events.push({ type: "unparsed" });
    }
  }
  return events;
}

function firstEventOfType(events: SseEventLike[], type: string) {
  return events.find((item) => item.type === type) ?? null;
}

function classifySmokeFailure(params: {
  caseItem: SmokeCase;
  toolName: string | null;
  toolInput: unknown;
  toolOutput: unknown;
  reason?: string;
}) {
  const { caseItem, toolName, toolInput, toolOutput, reason } = params;

  if (!toolName) {
    return {
      stage: ISSUE_INTENT as typeof ISSUE_INTENT,
      reason: reason ?? "未触发任何工具（进入文本路径或错误路径）。",
    };
  }

  if (!caseItem.expectedTools.includes(toolName)) {
    return {
      stage: ISSUE_INTENT as typeof ISSUE_INTENT,
      reason:
        reason ??
        `工具路由错误：期望 ${caseItem.expectedTools.join(" / ")}，实际 ${toolName}`,
    };
  }

  if (typeof caseItem.expectedInput === "function" && !caseItem.expectedInput(toolInput)) {
    return {
      stage: ISSUE_INFERENCE as typeof ISSUE_INFERENCE,
      reason: reason ?? `参数推断不符合预期：${JSON.stringify(toolInput)}`,
    };
  }

  if (!toolOutput) {
    return {
      stage: ISSUE_TOOL as typeof ISSUE_TOOL,
      reason: reason ?? "工具输出为空。",
    };
  }

  if (typeof caseItem.validateOutput === "function" && !caseItem.validateOutput(toolOutput)) {
    return {
      stage: ISSUE_TOOL as typeof ISSUE_TOOL,
      reason: reason ?? "工具输出格式不符合预期。",
    };
  }

  return {
    stage: ISSUE_TOOL as typeof ISSUE_TOOL,
    reason: reason ?? "未知失败。",
  };
}

async function runSmokeCase(caseItem: SmokeCase) {
  const response = await fetch("/api/chat/stream", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    cache: "no-store",
    body: JSON.stringify({
      id: `assistant-smoke-${caseItem.id}`,
      trigger: "regenerate-message",
      messages: [
        {
          id: `assistant-smoke-msg-${caseItem.id}`,
          role: "user",
          parts: [{ type: "text", text: caseItem.prompt }],
        },
      ],
      pageContext: {
        pathname: caseItem.pathname,
      },
    }),
  });

  const raw = await response.text();
  if (!response.ok) {
    return {
      ok: false as const,
      error: `HTTP ${response.status}: ${raw.slice(0, 240)}`,
      toolName: null,
      toolInput: null,
      toolOutput: null,
      finishReason: null,
    };
  }

  const events = parseSseEvents(raw);
  const toolInputEvent = firstEventOfType(events, "tool-input-available");
  const toolOutputEvent = firstEventOfType(events, "tool-output-available");
  const finishEvent = firstEventOfType(events, "finish");
  const errorEvent = firstEventOfType(events, "error");

  if (errorEvent) {
    return {
      ok: false as const,
      error: `stream error: ${JSON.stringify(errorEvent).slice(0, 240)}`,
      toolName: toolInputEvent?.toolName ?? null,
      toolInput: toolInputEvent?.input ?? null,
      toolOutput: toolOutputEvent?.output ?? null,
      finishReason: typeof finishEvent?.finishReason === "string" ? finishEvent.finishReason : null,
    };
  }

  return {
    ok: true as const,
    error: null,
    toolName: toolInputEvent?.toolName ?? null,
    toolInput: toolInputEvent?.input ?? null,
    toolOutput: toolOutputEvent?.output ?? null,
    finishReason: typeof finishEvent?.finishReason === "string" ? finishEvent.finishReason : null,
  };
}

export function AssistantSkillsConsole() {
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [usageMap, setUsageMap] = useState<Record<string, AssistantSkillUsageItem>>({});
  const [expandedSkillIds, setExpandedSkillIds] = useState<string[]>([]);
  const [smokeRunning, setSmokeRunning] = useState(false);
  const [smokeProgress, setSmokeProgress] = useState(0);
  const [smokeSummary, setSmokeSummary] = useState<SmokeSummary | null>(null);
  const [smokeFinishedAt, setSmokeFinishedAt] = useState<string | null>(null);

  const stats = useMemo(() => {
    const total = ASSISTANT_SKILLS.length;
    const toolCount = ASSISTANT_SKILLS.filter((item) => item.category === "tool").length;
    const inferenceCount = ASSISTANT_SKILLS.filter((item) => item.category === "inference").length;
    const sessionCount = ASSISTANT_SKILLS.filter((item) => item.category === "session").length;
    return {
      total,
      toolCount,
      inferenceCount,
      sessionCount,
    };
  }, []);

  const usageStats = useMemo(() => {
    const values = Object.values(usageMap);
    return {
      totalHits: values.reduce((sum, item) => sum + item.totalHits, 0),
      totalHits7d: values.reduce((sum, item) => sum + item.hits7d, 0),
      activeTools7d: values.filter((item) => item.hits7d > 0).length,
    };
  }, [usageMap]);

  const loadUsage = useCallback(async () => {
    setLoadingUsage(true);
    try {
      const payload = await requestJson<{ items: AssistantSkillUsageItem[] }>(
        "/api/admin/assistant-skills/usage"
      );
      const nextMap: Record<string, AssistantSkillUsageItem> = {};
      for (const item of payload.items) {
        nextMap[item.toolName] = item;
      }
      setUsageMap(nextMap);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载技能命中统计失败");
    } finally {
      setLoadingUsage(false);
    }
  }, []);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  const filtered = useMemo(() => {
    const normalizedKeyword = keyword.trim();

    return ASSISTANT_SKILLS.filter((item) => {
      if (category !== "all" && item.category !== category) {
        return false;
      }

      if (!normalizedKeyword) {
        return true;
      }

      const source = [
        item.functionName,
        item.toolName ?? "",
        item.componentName ?? "",
        (item.triggerKeywords ?? []).join(" "),
        item.description,
        item.examples.join(" "),
        item.sourceFile,
      ].join(" ");

      return includesKeyword(source, normalizedKeyword);
    });
  }, [category, keyword]);

  const handleReplayTest = useCallback((prompt: string) => {
    let normalized = prompt.trim();
    if (!normalized) {
      return;
    }

    if (normalized.includes("某某某")) {
      const studentName = window.prompt("请输入学生姓名（用于替换“某某某”）：", "")?.trim() ?? "";
      if (!studentName) {
        toast.info("已取消回放：未输入学生姓名。");
        return;
      }
      normalized = normalized.replaceAll("某某某", studentName);
    }

    if (normalized.includes("XXXXXXX")) {
      const studentNo = window.prompt("请输入学生学号（用于替换“XXXXXXX”）：", "")?.trim() ?? "";
      if (!studentNo) {
        toast.info("已取消回放：未输入学生学号。");
        return;
      }
      normalized = normalized.replaceAll("XXXXXXX", studentNo);
    }

    window.dispatchEvent(
      new CustomEvent("chat-widget:open", {
        detail: {
          expanded: true,
        },
      })
    );
    window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent("chat-widget:prompt", {
          detail: {
            prompt: normalized,
          },
        })
      );
    }, 120);
  }, []);

  const toggleExpand = useCallback((skillId: string) => {
    setExpandedSkillIds((prev) => {
      if (prev.includes(skillId)) {
        return prev.filter((id) => id !== skillId);
      }
      return [...prev, skillId];
    });
  }, []);

  const runSmoke = useCallback(async () => {
    if (smokeRunning) {
      return;
    }

    setSmokeRunning(true);
    setSmokeProgress(0);
    setSmokeSummary(null);

    const details: SmokeCaseResult[] = [];
    const byStage: SmokeSummary["byStage"] = {
      [ISSUE_INTENT]: 0,
      [ISSUE_INFERENCE]: 0,
      [ISSUE_TOOL]: 0,
    };

    try {
      for (const [index, caseItem] of CHAT_SMOKE_CASES.entries()) {
        const result = await runSmokeCase(caseItem);
        setSmokeProgress(index + 1);

        if (!result.ok) {
          const failed = classifySmokeFailure({
            caseItem,
            toolName: result.toolName,
            toolInput: result.toolInput,
            toolOutput: result.toolOutput,
            reason: result.error ?? undefined,
          });
          byStage[failed.stage] += 1;
          details.push({
            id: caseItem.id,
            prompt: caseItem.prompt,
            pass: false,
            stage: failed.stage,
            reason: failed.reason,
            toolName: result.toolName,
            finishReason: result.finishReason,
          });
          continue;
        }

        const toolName = result.toolName;
        const toolInput = result.toolInput;
        const toolOutput = result.toolOutput;

        let failed:
          | {
              stage: typeof ISSUE_INTENT | typeof ISSUE_INFERENCE | typeof ISSUE_TOOL;
              reason: string;
            }
          | null = null;

        if (!toolName || !caseItem.expectedTools.includes(toolName)) {
          failed = classifySmokeFailure({
            caseItem,
            toolName,
            toolInput,
            toolOutput,
          });
        } else if (typeof caseItem.expectedInput === "function" && !caseItem.expectedInput(toolInput)) {
          failed = classifySmokeFailure({
            caseItem,
            toolName,
            toolInput,
            toolOutput,
          });
        } else if (!toolOutput) {
          failed = classifySmokeFailure({
            caseItem,
            toolName,
            toolInput,
            toolOutput,
          });
        } else if (typeof caseItem.validateOutput === "function" && !caseItem.validateOutput(toolOutput)) {
          failed = classifySmokeFailure({
            caseItem,
            toolName,
            toolInput,
            toolOutput,
          });
        }

        if (failed) {
          byStage[failed.stage] += 1;
          details.push({
            id: caseItem.id,
            prompt: caseItem.prompt,
            pass: false,
            stage: failed.stage,
            reason: failed.reason,
            toolName,
            finishReason: result.finishReason,
          });
        } else {
          details.push({
            id: caseItem.id,
            prompt: caseItem.prompt,
            pass: true,
            stage: null,
            reason: null,
            toolName,
            finishReason: result.finishReason,
          });
        }
      }

      const failed = details.filter((item) => !item.pass).length;
      const summary: SmokeSummary = {
        total: CHAT_SMOKE_CASES.length,
        passed: CHAT_SMOKE_CASES.length - failed,
        failed,
        byStage,
        details,
      };
      setSmokeSummary(summary);
      setSmokeFinishedAt(new Date().toISOString());

      if (failed > 0) {
        toast.warning(`烟测完成：${summary.passed}/${summary.total} 通过，${summary.failed} 条失败。`);
      } else {
        toast.success(`烟测完成：${summary.total}/${summary.total} 全部通过。`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "执行助手烟测失败");
    } finally {
      setSmokeRunning(false);
    }
  }, [smokeRunning]);

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconFilter className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">助手技能台账</span>
                <Badge variant="outline">共 {stats.total} 项</Badge>
                <Badge
                  variant="outline"
                  className={categoryBadgeClassMap.tool}
                >
                  工具 {stats.toolCount}
                </Badge>
                <Badge
                  variant="outline"
                  className={categoryBadgeClassMap.inference}
                >
                  推断 {stats.inferenceCount}
                </Badge>
                <Badge
                  variant="outline"
                  className={categoryBadgeClassMap.session}
                >
                  会话 {stats.sessionCount}
                </Badge>
                <Badge variant="outline">7天命中 {usageStats.totalHits7d}</Badge>
                <Badge variant="outline">累计命中 {usageStats.totalHits}</Badge>
                <Badge variant="outline">7天活跃工具 {usageStats.activeTools7d}</Badge>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8"
                onClick={() => void loadUsage()}
                disabled={loadingUsage}
              >
                <IconRefresh data-icon="inline-start" className={loadingUsage ? "animate-spin" : undefined} />
                刷新命中统计
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              约定：每新增一个智能助手组件/函数/推断能力，都要同步补充到该页（数据源：`lib/assistant-skills-registry.ts`）。
            </p>
          </div>

          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[260px] flex-1">
                <IconSearch className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  className="h-9 pl-9"
                  placeholder="搜索函数名、工具名、组件名或示例问法"
                />
              </div>
              <Tabs
                value={category}
                onValueChange={(nextValue) => setCategory(nextValue as CategoryFilter)}
              >
                <TabsList className="h-9">
                  <TabsTrigger value="all">全部</TabsTrigger>
                  <TabsTrigger value="tool">工具函数</TabsTrigger>
                  <TabsTrigger value="inference">推断函数</TabsTrigger>
                  <TabsTrigger value="session">会话能力</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <div className="rounded-md border bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="text-sm font-medium text-foreground">智能体业务烟测</div>
                  <div className="text-xs text-muted-foreground">
                    一键回放关键问法，按链路归因：意图识别 / 推断函数 / 工具函数。
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8"
                  onClick={() => void runSmoke()}
                  disabled={smokeRunning}
                >
                  <IconRefresh data-icon="inline-start" className={smokeRunning ? "animate-spin" : undefined} />
                  {smokeRunning ? `执行中 ${smokeProgress}/${CHAT_SMOKE_CASES.length}` : "一键健康检查"}
                </Button>
              </div>

              {smokeSummary ? (
                <div className="mt-3 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">总计 {smokeSummary.total}</Badge>
                    <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                      通过 {smokeSummary.passed}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={
                        smokeSummary.failed > 0
                          ? "border-destructive/30 bg-destructive/10 text-destructive"
                          : "border-muted-foreground/20 bg-muted text-muted-foreground"
                      }
                    >
                      失败 {smokeSummary.failed}
                    </Badge>
                    <Badge variant="outline">意图识别 {smokeSummary.byStage[ISSUE_INTENT]}</Badge>
                    <Badge variant="outline">推断函数 {smokeSummary.byStage[ISSUE_INFERENCE]}</Badge>
                    <Badge variant="outline">工具函数 {smokeSummary.byStage[ISSUE_TOOL]}</Badge>
                    <Badge variant="outline">
                      最近执行 {smokeFinishedAt ? formatDateTimeInAppTimezone(smokeFinishedAt) : "-"}
                    </Badge>
                  </div>

                  {smokeSummary.failed > 0 ? (
                    <div className="rounded-md border bg-background">
                      <Table className="text-xs">
                        <TableHeader>
                          <TableRow>
                            <TableHead className="h-8 text-xs">用例</TableHead>
                            <TableHead className="h-8 text-xs">归因</TableHead>
                            <TableHead className="h-8 text-xs">命中工具</TableHead>
                            <TableHead className="h-8 text-xs">原因</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {smokeSummary.details
                            .filter((item) => !item.pass)
                            .map((item) => (
                              <TableRow key={`smoke-failed-${item.id}`}>
                                <TableCell className="align-top text-xs">
                                  <div className="font-mono text-[10px]">{item.id}</div>
                                  <div className="mt-1 text-xs text-muted-foreground">{item.prompt}</div>
                                </TableCell>
                                <TableCell className="align-top text-xs">
                                  <Badge
                                    variant="outline"
                                    className="border-destructive/30 bg-destructive/10 text-destructive"
                                  >
                                    <IconAlertTriangle className="h-3 w-3" />
                                    {item.stage}
                                  </Badge>
                                </TableCell>
                                <TableCell className="align-top text-xs font-mono">
                                  {item.toolName ?? "-"}
                                </TableCell>
                                <TableCell className="max-w-[520px] whitespace-normal text-xs text-muted-foreground">
                                  {item.reason ?? "-"}
                                </TableCell>
                              </TableRow>
                            ))}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                      本轮烟测未发现链路错误，意图识别、推断与工具输出均通过。
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            <div className="rounded-md border">
                <Table className="text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-9 text-xs">类型</TableHead>
                    <TableHead className="h-9 text-xs">函数名</TableHead>
                    <TableHead className="h-9 w-[34%] text-xs">主要作用</TableHead>
                    <TableHead className="h-9 w-[24%] text-xs">示例问法</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="h-20 text-center text-xs text-muted-foreground">
                        未匹配到技能，请调整搜索条件。
                      </TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((item) => {
                      const usage = item.toolName ? usageMap[item.toolName] : null;
                      const isExpanded = expandedSkillIds.includes(item.id);
                      return (
                        <Fragment key={item.id}>
                          <TableRow>
                            <TableCell className="text-xs">
                              <Badge
                                variant="outline"
                                className={`${categoryBadgeClassMap[item.category]} text-xs`}
                              >
                                {categoryLabelMap[item.category]}
                              </Badge>
                            </TableCell>
                            <TableCell className="max-w-[280px] whitespace-normal align-top text-xs">
                              <div className="flex items-center gap-2">
                                <code className="font-mono text-[10px] leading-4 text-foreground">
                                  {item.functionName}
                                </code>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 px-1.5 text-[10px] text-muted-foreground"
                                  onClick={() => toggleExpand(item.id)}
                                >
                                  {isExpanded ? (
                                    <>
                                      <IconChevronUp className="h-3 w-3" />
                                      收起
                                    </>
                                  ) : (
                                    <>
                                      <IconChevronDown className="h-3 w-3" />
                                      展开
                                    </>
                                  )}
                                </Button>
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-normal text-xs leading-relaxed text-foreground">
                              {item.description}
                            </TableCell>
                            <TableCell className="whitespace-normal align-top text-xs">
                              <div className="flex flex-wrap gap-1.5">
                                {item.examples.slice(0, 3).map((example) => (
                                  <Badge
                                    key={`${item.id}-${example}`}
                                    variant="secondary"
                                    className="text-[10px] font-normal whitespace-normal break-all"
                                    title={example}
                                  >
                                    {example}
                                  </Badge>
                                ))}
                              </div>
                            </TableCell>
                          </TableRow>
                          {isExpanded ? (
                            <TableRow>
                              <TableCell colSpan={4} className="bg-muted/20 p-0 align-top whitespace-normal">
                                <div className="flex flex-wrap items-stretch gap-3 p-3">
                                  <div className="min-w-0 flex-1 basis-[320px] space-y-2 rounded-md border bg-background p-2.5">
                                    <div className="text-[10px] font-medium text-muted-foreground">技术信息</div>
                                    <div className="space-y-1">
                                      <div className="flex min-w-0 items-center gap-1 rounded-md border bg-background px-2 py-1 text-[10px] text-muted-foreground">
                                        <span className="shrink-0">工具:</span>
                                        <span className="min-w-0 break-all font-mono">{item.toolName ?? "-"}</span>
                                      </div>
                                      <div className="flex min-w-0 items-center gap-1 rounded-md border bg-background px-2 py-1 text-[10px] text-muted-foreground">
                                        <span className="shrink-0">组件:</span>
                                        <span className="min-w-0 break-all font-mono">{item.componentName ?? "-"}</span>
                                      </div>
                                      <div className="flex min-w-0 items-center gap-1 rounded-md border bg-background px-2 py-1 text-[10px] text-muted-foreground">
                                        <span className="shrink-0">源码:</span>
                                        <span className="min-w-0 break-all font-mono">{item.sourceFile}</span>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="min-w-0 flex-1 basis-[320px] space-y-2 rounded-md border bg-background p-2.5">
                                    <div className="text-[10px] font-medium text-muted-foreground">触发关键词</div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {(item.triggerKeywords ?? []).length === 0 ? (
                                        <span className="text-[10px] text-muted-foreground">-</span>
                                      ) : (
                                        item.triggerKeywords?.slice(0, 10).map((keywordItem) => (
                                          <Badge
                                            key={`${item.id}-keyword-${keywordItem}`}
                                            variant="outline"
                                            className="text-[10px] font-normal"
                                          >
                                            {keywordItem}
                                          </Badge>
                                        ))
                                      )}
                                    </div>
                                  </div>
                                  <div className="min-w-0 flex-1 basis-[320px] space-y-2 rounded-md border bg-background p-2.5">
                                    <div className="text-[10px] font-medium text-muted-foreground">命中统计</div>
                                    <div className="flex flex-wrap gap-2 text-[10px]">
                                      <Badge variant="outline" className="font-mono">
                                        7天/累计: {usage ? `${usage.hits7d}/${usage.totalHits}` : "-"}
                                      </Badge>
                                      <Badge variant="outline" className="font-mono">
                                        自动/模型: {usage ? `${usage.autoHits}/${usage.llmToolHits}` : "-"}
                                      </Badge>
                                      <Badge variant="outline" className="font-mono">
                                        最近命中: {usage?.lastHitAt ? formatDateTimeInAppTimezone(usage.lastHitAt) : "-"}
                                      </Badge>
                                    </div>
                                  </div>
                                  <div className="min-w-0 flex-1 basis-[320px] space-y-2 rounded-md border bg-background p-2.5">
                                    <div className="text-[10px] font-medium text-muted-foreground">操作</div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-7 text-[10px]"
                                        onClick={() => handleReplayTest(item.examples[0] ?? "")}
                                        disabled={!item.examples[0]}
                                      >
                                        <IconPlayerPlay data-icon="inline-start" className="h-3 w-3" />
                                        回放示例
                                      </Button>
                                    </div>
                                  </div>
                                </div>
                              </TableCell>
                            </TableRow>
                          ) : null}
                        </Fragment>
                      );
                    })
                  )}
                </TableBody>
                </Table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
