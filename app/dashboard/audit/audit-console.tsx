"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  IconFilter,
  IconSearch,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { parseAsInteger, parseAsString, parseAsStringEnum, useQueryStates } from "nuqs";
import { toast } from "sonner";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useDashboardViewer } from "@/components/dashboard-viewer-provider";
import { DeviceIndicator } from "@/components/device-indicator";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type AuditActionCode =
  | "LOGIN"
  | "QUERY"
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "EXPORT"
  | "TASK_RUN";

type AuditLogItem = {
  id: string;
  userId?: string | null;
  userName?: string | null;
  action: AuditActionCode;
  resourceType?: string | null;
  resourceId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string;
};

type AuditLogsPayload = {
  items: AuditLogItem[];
  paging: {
    page: number;
    pageSize: number;
    total: number;
  };
};

type ActionMeta = {
  label: string;
  badgeClassName: string;
};

const actionMetaMap: Record<AuditActionCode, ActionMeta> = {
  LOGIN: {
    label: "登录",
    badgeClassName:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300",
  },
  QUERY: {
    label: "查询",
    badgeClassName:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  },
  CREATE: {
    label: "新增",
    badgeClassName:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300",
  },
  UPDATE: {
    label: "修改",
    badgeClassName:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  },
  DELETE: {
    label: "删除",
    badgeClassName:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
  },
  TASK_RUN: {
    label: "任务执行",
    badgeClassName:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  },
  EXPORT: {
    label: "导出",
    badgeClassName:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300",
  },
};

const actionOrder: AuditActionCode[] = [
  "LOGIN",
  "QUERY",
  "CREATE",
  "UPDATE",
  "DELETE",
  "TASK_RUN",
  "EXPORT",
];

const actionOptions: { value: AuditActionCode; label: string }[] = actionOrder.map(
  action => ({
    value: action,
    label: actionMetaMap[action].label,
  })
);

const actionFilterValues = ["all", ...actionOptions.map(option => option.value)] as const;
type ActionFilter = (typeof actionFilterValues)[number];
const PAGINATION_WINDOW = 5;

function actionLabel(action?: string) {
  if (!action) return "未知";
  return actionMetaMap[action as AuditActionCode]?.label || "未知";
}

function actionBadgeMeta(action?: string): ActionMeta {
  if (action && action in actionMetaMap) {
    return actionMetaMap[action as AuditActionCode];
  }

  return {
    label: "未知",
    badgeClassName:
      "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-500/30 dark:bg-slate-500/10 dark:text-slate-300",
  };
}

function renderActionBadge(action?: string) {
  const meta = actionBadgeMeta(action);

  return (
    <Badge
      variant="outline"
      className={meta.badgeClassName}
    >
      {meta.label}
    </Badge>
  );
}

function displayDate(value?: string | null) {
  return formatDateTimeInAppTimezone(value);
}

function displayResource(resourceType?: string | null, resourceId?: string | null) {
  if (!resourceType && !resourceId) {
    return "-";
  }

  if (resourceType && resourceId) {
    return `${resourceType} / ${resourceId}`;
  }

  return resourceType || resourceId || "-";
}

function buildPaginationPages(currentPage: number, totalPages: number) {
  if (totalPages <= PAGINATION_WINDOW) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  let start = Math.max(1, currentPage - Math.floor(PAGINATION_WINDOW / 2));
  let end = start + PAGINATION_WINDOW - 1;

  if (end > totalPages) {
    end = totalPages;
    start = end - PAGINATION_WINDOW + 1;
  }

  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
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

export function AuditConsole() {
  const viewer = useDashboardViewer();
  const canAdminRead =
    viewer.roleCodes.includes("ADMIN") || viewer.roleCodes.includes("FUNDING_STAFF");

  const [queryFilters, setQueryFilters] = useQueryStates(
    {
      action: parseAsStringEnum([...actionFilterValues]).withDefault("all"),
      userId: parseAsString.withDefault(""),
      keyword: parseAsString.withDefault(""),
      page: parseAsInteger.withDefault(1),
    },
    {
      history: "replace",
    }
  );

  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [paging, setPaging] = useState({
    page: 1,
    pageSize: 14,
    total: 0,
  });

  const [userIdInput, setUserIdInput] = useState(queryFilters.userId);
  const [keywordInput, setKeywordInput] = useState(queryFilters.keyword);
  const debouncedUserId = useDebouncedValue(userIdInput, 350);
  const debouncedKeyword = useDebouncedValue(keywordInput, 350);

  useEffect(() => {
    setUserIdInput(queryFilters.userId);
  }, [queryFilters.userId]);

  useEffect(() => {
    setKeywordInput(queryFilters.keyword);
  }, [queryFilters.keyword]);

  useEffect(() => {
    const normalizedUserId = debouncedUserId.trim().slice(0, 64);
    if (normalizedUserId !== userIdInput.trim().slice(0, 64)) {
      return;
    }
    if (normalizedUserId === queryFilters.userId) {
      return;
    }

    void setQueryFilters({
      userId: normalizedUserId,
      page: 1,
    });
  }, [debouncedUserId, queryFilters.userId, setQueryFilters, userIdInput]);

  useEffect(() => {
    const normalizedKeyword = debouncedKeyword.trim().slice(0, 128);
    if (normalizedKeyword !== keywordInput.trim().slice(0, 128)) {
      return;
    }
    if (normalizedKeyword === queryFilters.keyword) {
      return;
    }

    void setQueryFilters({
      keyword: normalizedKeyword,
      page: 1,
    });
  }, [debouncedKeyword, keywordInput, queryFilters.keyword, setQueryFilters]);

  const loadAuditLogs = useCallback(async () => {
    if (!canAdminRead) {
      return;
    }

    setLoadingAuditLogs(true);
    try {
      const search = new URLSearchParams({
        page: String(queryFilters.page),
        pageSize: String(paging.pageSize),
      });

      if (queryFilters.action !== "all") {
        search.set("action", queryFilters.action);
      }
      if (queryFilters.userId.trim()) {
        search.set("userId", queryFilters.userId.trim());
      }
      if (queryFilters.keyword.trim()) {
        search.set("keyword", queryFilters.keyword.trim());
      }

      const payload = await requestJson<AuditLogsPayload>(
        `/api/admin/audit-logs?${search.toString()}`
      );
      setAuditLogs(payload.items);
      setPaging(payload.paging);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载审计日志失败");
    } finally {
      setLoadingAuditLogs(false);
    }
  }, [
    canAdminRead,
    queryFilters.action,
    queryFilters.keyword,
    queryFilters.page,
    queryFilters.userId,
    paging.pageSize,
  ]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const totalPages = useMemo(() => {
    return Math.max(1, Math.ceil(paging.total / paging.pageSize));
  }, [paging.pageSize, paging.total]);

  const pageNumbers = useMemo(
    () => buildPaginationPages(queryFilters.page, totalPages),
    [queryFilters.page, totalPages]
  );

  const hasActiveFilters = Boolean(
    queryFilters.action !== "all" || userIdInput.trim() || keywordInput.trim()
  );

  const paginationButtonClass =
    "inline-flex h-7 items-center justify-center gap-1 rounded-[min(var(--radius-md),12px)] border border-border bg-background px-2.5 text-[0.8rem] font-medium text-foreground transition hover:bg-muted";
  const pageNumberButtonClass =
    "inline-flex size-7 items-center justify-center rounded-md text-sm font-medium transition";

  if (!canAdminRead) {
    return (
      <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
        <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground shadow-sm">
            当前账号没有管理查看权限，无法访问安全审计页面。
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <IconFilter className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">筛选条件</span>
              {hasActiveFilters ? (
                <Badge variant="secondary" className="ml-2 text-xs">
                  已筛选
                </Badge>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="w-full md:w-40">
                <Select
                  value={queryFilters.action}
                  onValueChange={value =>
                    void setQueryFilters({
                      action: (value || "all") as ActionFilter,
                      page: 1,
                    })
                  }
                >
                  <SelectTrigger id="auditAction" className="w-full border-border/80 px-3">
                    <span className="flex-1 text-left">
                      {queryFilters.action === "all"
                        ? "全部动作"
                        : actionLabel(queryFilters.action)}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部动作</SelectItem>
                    {actionOptions.map(option => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="w-full md:w-52">
                <Input
                  id="auditUserId"
                  value={userIdInput}
                  onChange={event => setUserIdInput(event.target.value)}
                  placeholder="用户ID（可选）"
                  className="border-border/80 px-3"
                />
              </div>

              <div className="relative min-w-80 md:max-w-160">
                <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="auditKeyword"
                  value={keywordInput}
                  onChange={event => setKeywordInput(event.target.value)}
                  placeholder="搜索资源类型/资源ID"
                  className="border-border/80 pl-9"
                />
              </div>

              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="清除筛选"
                  className="size-8 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                  onClick={() => {
                    setUserIdInput("");
                    setKeywordInput("");
                    void setQueryFilters({
                      action: "all",
                      userId: "",
                      keyword: "",
                      page: 1,
                    });
                  }}
                >
                  <IconX className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    动作
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    用户名
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    资源
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    IP
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    设备
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    时间
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {auditLogs.map(log => (
                  <tr className="transition-colors hover:bg-muted/50" key={log.id}>
                    <td className="whitespace-nowrap px-4 py-2 text-xs">
                      {renderActionBadge(log.action)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                      {log.userName || log.userId || "-"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                      {displayResource(log.resourceType, log.resourceId)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground">
                      {log.ip || "-"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground">
                      <DeviceIndicator userAgent={log.userAgent} ip={log.ip} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                      {displayDate(log.createdAt)}
                    </td>
                  </tr>
                ))}

                {auditLogs.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center" colSpan={6}>
                      <div className="flex flex-col items-center gap-3">
                        <IconUsers className="h-12 w-12 text-muted-foreground/50" />
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {loadingAuditLogs ? "审计日志加载中..." : "暂无审计数据"}
                          </p>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col items-center justify-between gap-4 border-t px-4 py-4 sm:flex-row sm:px-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>每页展示</span>
              <span className="font-medium text-foreground">{paging.pageSize}</span>
              <span>条，第</span>
              <span className="font-medium text-foreground">{queryFilters.page}</span>
              <span>页，共</span>
              <span className="font-medium text-foreground">{paging.total}</span>
              <span>条</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={paginationButtonClass}
                disabled={queryFilters.page <= 1 || loadingAuditLogs}
                onClick={() =>
                  void setQueryFilters({
                    page: Math.max(1, queryFilters.page - 1),
                  })
                }
              >
                上一页
              </Button>
              <div className="flex items-center gap-1">
                {pageNumbers.map(pageNumber => (
                  <Button
                    type="button"
                    key={pageNumber}
                    size="sm"
                    variant={pageNumber === queryFilters.page ? "default" : "ghost"}
                    className={pageNumberButtonClass}
                    disabled={loadingAuditLogs}
                    onClick={() =>
                      void setQueryFilters({
                        page: pageNumber,
                      })
                    }
                  >
                    {pageNumber}
                  </Button>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={paginationButtonClass}
                disabled={queryFilters.page >= totalPages || loadingAuditLogs}
                onClick={() =>
                  void setQueryFilters({
                    page: queryFilters.page + 1,
                  })
                }
              >
                下一页
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
