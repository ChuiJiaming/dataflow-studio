"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  IconEdit,
  IconEye,
  IconFilter,
  IconPlus,
  IconRefresh,
  IconStar,
  IconX,
} from "@tabler/icons-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type RuleStatusValue = "ACTIVE" | "INACTIVE";
type RuleOperator = ">=" | "<=" | ">" | "<" | "=";
type RuleLogicGroup = "AND" | "OR";
type SheetMode = "view" | "edit";

type RuleCondition = {
  id: string;
  metricKey: string;
  operator: RuleOperator;
  thresholdValue: string;
  logicGroup: RuleLogicGroup;
};

type RuleItem = {
  id: string;
  name: string;
  status: RuleStatusValue;
  isDefault: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  conditions: RuleCondition[];
};

type RuleConditionDraft = {
  metricKey: string;
  operator: RuleOperator;
  thresholdValue: string;
  logicGroup: RuleLogicGroup;
};

const ruleMetricOptions = [
  {
    value: "avg_monthly_txn_count",
    label: "月均消费笔数",
    optionLabel: "月均消费笔数 (Average Month TXN Count)",
  },
  {
    value: "avg_daily_amount",
    label: "日均消费金额",
    optionLabel: "日均消费金额 (Average Daily Amount)",
  },
  {
    value: "total_txn_count",
    label: "总消费笔数",
    optionLabel: "总消费笔数 (Total TXN Count)",
  },
  {
    value: "total_amount",
    label: "总消费金额",
    optionLabel: "总消费金额 (Total Amount)",
  },
  {
    value: "consume_days",
    label: "消费天数",
    optionLabel: "消费天数 (Consume Days)",
  },
] as const;

const ruleOperatorOptions: RuleOperator[] = [">=", "<=", ">", "<", "="];
const ruleLogicOptions: RuleLogicGroup[] = ["AND", "OR"];

const metricLabelMap: Record<string, string> = Object.fromEntries(
  ruleMetricOptions.map((item) => [item.value, item.label])
);

const statusLabelMap: Record<RuleStatusValue, string> = {
  ACTIVE: "启用",
  INACTIVE: "禁用",
};

const logicLabelMap: Record<RuleLogicGroup, string> = {
  AND: "且",
  OR: "或",
};

const controlClassName = "h-9";
const selectTriggerClassName = "!h-9 !min-h-9 px-3 py-0";
const selectContentProps = {
  side: "bottom" as const,
  sideOffset: 6,
  align: "start" as const,
  alignItemWithTrigger: false,
};

function statusBadgeClass(value: RuleStatusValue) {
  if (value === "ACTIVE") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
}

function formatDateTime(value?: string | null) {
  return formatDateTimeInAppTimezone(value);
}

function metricLabel(metricKey: string) {
  return metricLabelMap[metricKey] ?? metricKey;
}

function makeDefaultCondition(): RuleConditionDraft {
  return {
    metricKey: ruleMetricOptions[0].value,
    operator: ">=",
    thresholdValue: "",
    logicGroup: "AND",
  };
}

function normalizeRuleToDraft(rule: RuleItem): RuleConditionDraft[] {
  if (rule.conditions.length === 0) {
    return [makeDefaultCondition()];
  }

  return rule.conditions.map((condition) => ({
    metricKey: condition.metricKey,
    operator: condition.operator,
    thresholdValue: condition.thresholdValue,
    logicGroup: condition.logicGroup,
  }));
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

function parseConditionPayload(conditions: RuleConditionDraft[]) {
  const metricKeySet = new Set<string>();
  const parsedConditions: Array<{
    metricKey: string;
    operator: RuleOperator;
    thresholdValue: number;
    logicGroup: RuleLogicGroup;
  }> = [];

  for (const condition of conditions) {
    const metricKey = condition.metricKey.trim();
    if (!metricKey) {
      toast.error("请选择指标");
      return null;
    }
    if (metricKeySet.has(metricKey)) {
      toast.error("同一条规则里指标不能重复");
      return null;
    }
    metricKeySet.add(metricKey);

    const thresholdValue = Number(condition.thresholdValue);
    if (!Number.isFinite(thresholdValue)) {
      toast.error("请填写有效的阈值");
      return null;
    }

    parsedConditions.push({
      metricKey,
      operator: condition.operator,
      thresholdValue,
      logicGroup: condition.logicGroup,
    });
  }

  return parsedConditions;
}

export function RulesConsole() {
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [rules, setRules] = useState<RuleItem[]>([]);

  const [newRuleName, setNewRuleName] = useState("");
  const [newRuleStatus, setNewRuleStatus] = useState<RuleStatusValue>("ACTIVE");
  const [newRuleIsDefault, setNewRuleIsDefault] = useState(false);
  const [newRuleConditions, setNewRuleConditions] = useState<RuleConditionDraft[]>([
    makeDefaultCondition(),
  ]);

  const [sheetMode, setSheetMode] = useState<SheetMode | null>(null);
  const [activeRule, setActiveRule] = useState<RuleItem | null>(null);

  const [editRuleName, setEditRuleName] = useState("");
  const [editRuleStatus, setEditRuleStatus] = useState<RuleStatusValue>("ACTIVE");
  const [editRuleIsDefault, setEditRuleIsDefault] = useState(false);
  const [editRuleConditions, setEditRuleConditions] = useState<RuleConditionDraft[]>([
    makeDefaultCondition(),
  ]);

  const totalRuleCount = useMemo(() => rules.length, [rules]);
  const isSheetOpen = Boolean(sheetMode && activeRule);

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await requestJson<{ items: RuleItem[] }>("/api/stat/rules");
      setRules(payload.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载规则列表失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const updateNewCondition = useCallback(
    (index: number, patch: Partial<RuleConditionDraft>) => {
      setNewRuleConditions((prev) =>
        prev.map((condition, conditionIndex) =>
          conditionIndex === index ? { ...condition, ...patch } : condition
        )
      );
    },
    []
  );

  const updateEditCondition = useCallback(
    (index: number, patch: Partial<RuleConditionDraft>) => {
      setEditRuleConditions((prev) =>
        prev.map((condition, conditionIndex) =>
          conditionIndex === index ? { ...condition, ...patch } : condition
        )
      );
    },
    []
  );

  const addNewCondition = useCallback(() => {
    setNewRuleConditions((prev) => [...prev, makeDefaultCondition()]);
  }, []);

  const addEditCondition = useCallback(() => {
    setEditRuleConditions((prev) => [...prev, makeDefaultCondition()]);
  }, []);

  const removeNewCondition = useCallback((index: number) => {
    setNewRuleConditions((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, conditionIndex) => conditionIndex !== index);
    });
  }, []);

  const removeEditCondition = useCallback((index: number) => {
    setEditRuleConditions((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, conditionIndex) => conditionIndex !== index);
    });
  }, []);

  const openViewRule = useCallback((rule: RuleItem) => {
    setActiveRule(rule);
    setSheetMode("view");
  }, []);

  const openEditRule = useCallback((rule: RuleItem) => {
    setActiveRule(rule);
    setEditRuleName(rule.name);
    setEditRuleStatus(rule.status);
    setEditRuleIsDefault(rule.isDefault);
    setEditRuleConditions(normalizeRuleToDraft(rule));
    setSheetMode("edit");
  }, []);

  const closeSheet = useCallback(() => {
    setSheetMode(null);
    setActiveRule(null);
  }, []);

  const handleCreateRule = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();

      const name = newRuleName.trim();
      if (!name) {
        toast.error("请输入规则名称");
        return;
      }

      const parsedConditions = parseConditionPayload(newRuleConditions);
      if (!parsedConditions) {
        return;
      }

      setCreating(true);
      try {
        await requestJson<RuleItem>("/api/stat/rules", {
          method: "POST",
          body: JSON.stringify({
            name,
            status: newRuleStatus,
            isDefault: newRuleIsDefault,
            conditions: parsedConditions,
          }),
        });

        toast.success("规则已新增");
        setNewRuleName("");
        setNewRuleStatus("ACTIVE");
        setNewRuleIsDefault(false);
        setNewRuleConditions([makeDefaultCondition()]);
        await loadRules();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "新增规则失败");
      } finally {
        setCreating(false);
      }
    },
    [loadRules, newRuleConditions, newRuleIsDefault, newRuleName, newRuleStatus]
  );

  const handleUpdateRule = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!activeRule) return;

      const name = editRuleName.trim();
      if (!name) {
        toast.error("请输入规则名称");
        return;
      }

      const parsedConditions = parseConditionPayload(editRuleConditions);
      if (!parsedConditions) {
        return;
      }

      setUpdating(true);
      try {
        await requestJson<RuleItem>(`/api/stat/rules/${activeRule.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name,
            status: editRuleStatus,
            isDefault: editRuleIsDefault,
            conditions: parsedConditions,
          }),
        });

        toast.success("规则已更新");
        await loadRules();
        closeSheet();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "更新规则失败");
      } finally {
        setUpdating(false);
      }
    },
    [
      activeRule,
      closeSheet,
      editRuleConditions,
      editRuleIsDefault,
      editRuleName,
      editRuleStatus,
      loadRules,
    ]
  );

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <IconFilter className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">规则列表</span>
              <Badge variant="secondary" className="ml-2 text-xs">
                共 {totalRuleCount} 条
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ml-auto"
                onClick={() => void loadRules()}
                disabled={loading}
              >
                <IconRefresh data-icon="inline-start" />
                刷新
              </Button>
            </div>

            <form className="space-y-3 rounded-lg border p-3" onSubmit={handleCreateRule}>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="newRuleName"
                  placeholder="规则名称"
                  value={newRuleName}
                  className={`${controlClassName} w-full max-w-[360px]`}
                  onChange={(event) => setNewRuleName(event.target.value)}
                />

                <Select
                  value={newRuleStatus}
                  onValueChange={(value) =>
                    setNewRuleStatus(value === "INACTIVE" ? "INACTIVE" : "ACTIVE")
                  }
                >
                  <SelectTrigger id="newRuleStatus" className={`${selectTriggerClassName} w-[116px]`}>
                    <span className="truncate text-left">
                      {statusLabelMap[newRuleStatus]}
                    </span>
                  </SelectTrigger>
                  <SelectContent {...selectContentProps}>
                    <SelectItem value="ACTIVE">启用</SelectItem>
                    <SelectItem value="INACTIVE">禁用</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={newRuleIsDefault ? "DEFAULT" : "NORMAL"}
                  onValueChange={(value) => setNewRuleIsDefault(value === "DEFAULT")}
                >
                  <SelectTrigger className={`${selectTriggerClassName} w-[126px]`}>
                    <span className="truncate text-left">
                      {newRuleIsDefault ? "默认规则" : "普通规则"}
                    </span>
                  </SelectTrigger>
                  <SelectContent {...selectContentProps}>
                    <SelectItem value="DEFAULT">默认规则</SelectItem>
                    <SelectItem value="NORMAL">普通规则</SelectItem>
                  </SelectContent>
                </Select>

                <Button
                  type="button"
                  variant="outline"
                  className={controlClassName}
                  onClick={addNewCondition}
                >
                  <IconPlus data-icon="inline-start" />
                  添加条件
                </Button>
                <Button type="submit" className={controlClassName} disabled={creating}>
                  {creating ? "新增中..." : "新增规则"}
                </Button>
              </div>

              <div className="space-y-2">
                {newRuleConditions.map((condition, index) => (
                  <div
                    key={`new-rule-condition-${index}`}
                    className="grid items-end gap-2 rounded-md border p-2 lg:grid-cols-[330px_96px_140px_96px_auto]"
                  >
                    <Select
                      value={condition.metricKey}
                      onValueChange={(value) =>
                        updateNewCondition(index, {
                          metricKey: value ?? ruleMetricOptions[0].value,
                        })
                      }
                    >
                      <SelectTrigger className={`${selectTriggerClassName} w-full`}>
                        <span className="truncate text-left">
                          {metricLabel(condition.metricKey)}
                        </span>
                      </SelectTrigger>
                      <SelectContent {...selectContentProps}>
                        {ruleMetricOptions.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.optionLabel}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={condition.operator}
                      onValueChange={(value) =>
                        updateNewCondition(index, {
                          operator: (value as RuleOperator) ?? ">=",
                        })
                      }
                    >
                      <SelectTrigger className={`${selectTriggerClassName} w-full`}>
                        <span className="text-left">{condition.operator}</span>
                      </SelectTrigger>
                      <SelectContent {...selectContentProps}>
                        {ruleOperatorOptions.map((operator) => (
                          <SelectItem key={operator} value={operator}>
                            {operator}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Input
                      inputMode="decimal"
                      placeholder="阈值"
                      className={controlClassName}
                      value={condition.thresholdValue}
                      onChange={(event) =>
                        updateNewCondition(index, { thresholdValue: event.target.value })
                      }
                    />

                    <Select
                      value={condition.logicGroup}
                      onValueChange={(value) =>
                        updateNewCondition(index, {
                          logicGroup: (value as RuleLogicGroup) ?? "AND",
                        })
                      }
                    >
                      <SelectTrigger className={`${selectTriggerClassName} w-full`}>
                        <span className="text-left">
                          {logicLabelMap[condition.logicGroup]}
                        </span>
                      </SelectTrigger>
                      <SelectContent {...selectContentProps}>
                        <SelectItem value="AND">且</SelectItem>
                        <SelectItem value="OR">或</SelectItem>
                      </SelectContent>
                    </Select>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="删除条件"
                      className="h-9 w-9 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                      onClick={() => removeNewCondition(index)}
                      disabled={newRuleConditions.length <= 1}
                    >
                      <IconX />
                    </Button>
                  </div>
                ))}
              </div>
            </form>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    规则名称
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    状态
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    规则条件
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    更新时间
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rules.map((rule) => (
                  <tr key={rule.id} className="transition-colors hover:bg-muted/50">
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm font-medium text-foreground">
                      <div className="inline-flex items-center gap-2">
                        <span className={rule.isDefault ? "text-primary" : undefined}>
                          {rule.name}
                        </span>
                        {rule.isDefault ? (
                          <Badge
                            variant="outline"
                            className="border-primary/30 bg-primary/10 text-primary"
                          >
                            <IconStar data-icon="inline-start" />
                            默认
                          </Badge>
                        ) : null}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm">
                      <Badge variant="outline" className={statusBadgeClass(rule.status)}>
                        {statusLabelMap[rule.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-sm text-foreground">
                      <div className="flex max-w-[560px] flex-wrap gap-1.5">
                        {rule.conditions.map((condition, index) => (
                          <Badge
                            key={condition.id}
                            variant="outline"
                            className="font-normal text-foreground"
                          >
                            {metricLabel(condition.metricKey)} {condition.operator}{" "}
                            {condition.thresholdValue}
                            {index < rule.conditions.length - 1
                              ? ` ${logicLabelMap[condition.logicGroup]}`
                              : ""}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm text-muted-foreground">
                      {formatDateTime(rule.updatedAt)}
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
                          onClick={() => openViewRule(rule)}
                        >
                          <IconEye data-icon="inline-start" />
                          查看
                        </Button>
                        <span className="h-3.5 w-px bg-border/80" />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="rounded-none"
                          onClick={() => openEditRule(rule)}
                        >
                          <IconEdit data-icon="inline-start" />
                          编辑
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}

                {rules.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center text-sm text-muted-foreground" colSpan={5}>
                      {loading ? "规则加载中..." : "暂无规则数据"}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Sheet
        open={isSheetOpen}
        onOpenChange={(open) => {
          if (!open) {
            closeSheet();
          }
        }}
      >
        <SheetContent side="right" className="w-full sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{sheetMode === "edit" ? "编辑规则" : "规则详情"}</SheetTitle>
            <SheetDescription>
              {activeRule
                ? `${activeRule.name} · ${statusLabelMap[activeRule.status]}`
                : sheetMode === "edit"
                ? "编辑当前规则内容"
                : "查看当前规则内容"}
            </SheetDescription>
          </SheetHeader>

          <ScrollArea className="h-[calc(100svh-9.25rem)] px-4 pb-4">
            {sheetMode === "view" && activeRule ? (
              <div className="flex flex-col gap-3">
                <div className="space-y-2 rounded-md border p-3 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">规则名称：</span>
                    <span className="font-medium text-foreground">{activeRule.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">状态：</span>
                    <Badge
                      variant="outline"
                      className={statusBadgeClass(activeRule.status)}
                    >
                      {statusLabelMap[activeRule.status]}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">默认规则：</span>
                    <span>{activeRule.isDefault ? "是" : "否"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">创建人：</span>
                    <span>{activeRule.createdBy}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">更新时间：</span>
                    <span>{formatDateTime(activeRule.updatedAt)}</span>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b bg-muted/40">
                        <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          指标
                        </th>
                        <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          运算符
                        </th>
                        <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          阈值
                        </th>
                        <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          逻辑
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {activeRule.conditions.map((condition) => (
                        <tr key={condition.id} className="hover:bg-muted/50">
                          <td className="px-3 py-2 text-sm">{metricLabel(condition.metricKey)}</td>
                          <td className="px-3 py-2 text-sm">{condition.operator}</td>
                          <td className="px-3 py-2 text-sm">{condition.thresholdValue}</td>
                          <td className="px-3 py-2 text-sm">
                            {logicLabelMap[condition.logicGroup]}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {sheetMode === "edit" && activeRule ? (
              <form className="flex flex-col gap-3" onSubmit={handleUpdateRule}>
                <div className="grid gap-2 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground">规则名称</div>
                    <Input
                      value={editRuleName}
                      placeholder="规则名称"
                      className={`${controlClassName} w-full`}
                      onChange={(event) => setEditRuleName(event.target.value)}
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground">状态</div>
                    <Select
                      value={editRuleStatus}
                      onValueChange={(value) =>
                        setEditRuleStatus(value === "INACTIVE" ? "INACTIVE" : "ACTIVE")
                      }
                    >
                      <SelectTrigger className={`${selectTriggerClassName} w-full`}>
                        <span className="truncate text-left">
                          {statusLabelMap[editRuleStatus]}
                        </span>
                      </SelectTrigger>
                      <SelectContent {...selectContentProps}>
                        <SelectItem value="ACTIVE">启用</SelectItem>
                        <SelectItem value="INACTIVE">禁用</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground">默认</div>
                    <Select
                      value={editRuleIsDefault ? "DEFAULT" : "NORMAL"}
                      onValueChange={(value) => setEditRuleIsDefault(value === "DEFAULT")}
                    >
                      <SelectTrigger className={`${selectTriggerClassName} w-full`}>
                        <span className="truncate text-left">
                          {editRuleIsDefault ? "默认规则" : "普通规则"}
                        </span>
                      </SelectTrigger>
                      <SelectContent {...selectContentProps}>
                        <SelectItem value="DEFAULT">默认规则</SelectItem>
                        <SelectItem value="NORMAL">普通规则</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className={controlClassName}
                    onClick={addEditCondition}
                  >
                    <IconPlus data-icon="inline-start" />
                    添加条件
                  </Button>
                  <Button type="submit" className={controlClassName} disabled={updating}>
                    {updating ? "保存中..." : "保存修改"}
                  </Button>
                </div>

                <div className="space-y-2">
                  {editRuleConditions.map((condition, index) => (
                    <div
                      key={`edit-rule-condition-${index}`}
                      className="space-y-2 rounded-md border p-3"
                    >
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-muted-foreground">指标</div>
                        <Select
                          value={condition.metricKey}
                          onValueChange={(value) =>
                            updateEditCondition(index, {
                              metricKey: value ?? ruleMetricOptions[0].value,
                            })
                          }
                        >
                          <SelectTrigger className={`${selectTriggerClassName} w-full`}>
                            <span className="truncate text-left">
                              {metricLabel(condition.metricKey)}
                            </span>
                          </SelectTrigger>
                          <SelectContent {...selectContentProps}>
                            {ruleMetricOptions.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.optionLabel}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="grid items-start gap-2 md:grid-cols-[110px_minmax(0,1fr)_110px_auto]">
                        <div className="space-y-1">
                          <div className="text-xs font-medium text-muted-foreground">运算符</div>
                          <Select
                            value={condition.operator}
                            onValueChange={(value) =>
                              updateEditCondition(index, {
                                operator: (value as RuleOperator) ?? ">=",
                              })
                            }
                          >
                            <SelectTrigger className={`${selectTriggerClassName} w-full`}>
                              <span className="text-left">{condition.operator}</span>
                            </SelectTrigger>
                            <SelectContent {...selectContentProps}>
                              {ruleOperatorOptions.map((operator) => (
                                <SelectItem key={operator} value={operator}>
                                  {operator}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <div className="text-xs font-medium text-muted-foreground">阈值</div>
                          <Input
                            inputMode="decimal"
                            placeholder="阈值"
                            className={controlClassName}
                            value={condition.thresholdValue}
                            onChange={(event) =>
                              updateEditCondition(index, { thresholdValue: event.target.value })
                            }
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="text-xs font-medium text-muted-foreground">逻辑</div>
                          <Select
                            value={condition.logicGroup}
                            onValueChange={(value) =>
                              updateEditCondition(index, {
                                logicGroup: (value as RuleLogicGroup) ?? "AND",
                              })
                            }
                          >
                            <SelectTrigger className={`${selectTriggerClassName} w-full`}>
                              <span className="text-left">
                                {logicLabelMap[condition.logicGroup]}
                              </span>
                            </SelectTrigger>
                            <SelectContent {...selectContentProps}>
                              <SelectItem value="AND">且</SelectItem>
                              <SelectItem value="OR">或</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <div className="text-xs font-medium text-transparent">删除</div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="删除条件"
                            className="h-9 w-9 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                            onClick={() => removeEditCondition(index)}
                            disabled={editRuleConditions.length <= 1}
                          >
                            <IconX />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </form>
            ) : null}
          </ScrollArea>
        </SheetContent>
      </Sheet>
    </div>
  );
}
