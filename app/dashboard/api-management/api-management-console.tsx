"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  IconCheck,
  IconCopy,
  IconFilter,
  IconKey,
  IconPlus,
  IconRefresh,
  IconShield,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { toast } from "sonner";

import { useDashboardViewer } from "@/components/dashboard-viewer-provider";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type OpenApiScope = "runs.read" | "data.read" | "download.read" | "chat";

type ApiTokenItem = {
  id: string;
  userId: string;
  isOwner: boolean;
  userName: string;
  userEmail: string;
  createdBy: string;
  label: string;
  tokenPrefix: string;
  scopes: OpenApiScope[];
  lastUsedAt?: string | null;
  lastUsedIp?: string | null;
  lastUsedUserAgent?: string | null;
  revokedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

type ApiTokenListPayload = {
  items: ApiTokenItem[];
};

type CreateApiTokenPayload = {
  token: string;
  item: ApiTokenItem;
};

type ApiTokenDetailPayload = {
  id: string;
  token: string;
  tokenPrefix: string;
  revokedAt?: string | null;
};

type StatusFilter = "active" | "revoked" | "all";

const scopeOptions: Array<{ value: OpenApiScope; label: string; description: string }> = [
  {
    value: "runs.read",
    label: "runs.read",
    description: "批次与统计结果查询",
  },
  {
    value: "data.read",
    label: "data.read",
    description: "学生 / 辅导员 / 消费列表查询",
  },
  {
    value: "download.read",
    label: "download.read",
    description: "CSV / DOCX 下载",
  },
  {
    value: "chat",
    label: "chat",
    description: "对外 Chat 会话调用（预留）",
  },
];

const scopeLabelMap: Record<OpenApiScope, string> = {
  "runs.read": "批次数据",
  "data.read": "基础数据",
  "download.read": "文件下载",
  chat: "对外聊天",
};

function formatDateTime(value?: string | null) {
  return formatDateTimeInAppTimezone(value);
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

function isActiveToken(item: ApiTokenItem) {
  return !item.revokedAt;
}

function tokenStatusLabel(item: ApiTokenItem) {
  return isActiveToken(item) ? "可用" : "已吊销";
}

export function ApiManagementConsole() {
  const viewer = useDashboardViewer();
  const canAdminRead =
    viewer.roleCodes.includes("ADMIN") || viewer.roleCodes.includes("FUNDING_STAFF");

  const [loadingTokens, setLoadingTokens] = useState(false);
  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [keywordInput, setKeywordInput] = useState("");

  const [createSheetOpen, setCreateSheetOpen] = useState(false);
  const [createUserId, setCreateUserId] = useState(viewer.userId);
  const [createLabel, setCreateLabel] = useState("");
  const [createScopes, setCreateScopes] = useState<OpenApiScope[]>([
    "runs.read",
    "data.read",
    "download.read",
    "chat",
  ]);
  const [creatingToken, setCreatingToken] = useState(false);

  const [freshToken, setFreshToken] = useState<{
    token: string;
    tokenPrefix: string;
    userName: string;
    label: string;
  } | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<ApiTokenItem | null>(null);
  const [revokingTokenId, setRevokingTokenId] = useState<string | null>(null);
  const [copyingTokenId, setCopyingTokenId] = useState<string | null>(null);

  const hasFilters = statusFilter !== "active" || Boolean(keywordInput.trim());

  const loadTokens = useCallback(async () => {
    if (!canAdminRead) {
      return;
    }

    setLoadingTokens(true);
    try {
      const search = new URLSearchParams();
      search.set("userId", viewer.userId);
      if (statusFilter !== "active") {
        search.set("includeRevoked", "true");
      }

      const queryString = search.toString();
      const payload = await requestJson<ApiTokenListPayload>(
        `/api/admin/api-tokens${queryString ? `?${queryString}` : ""}`
      );
      setTokens(payload.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载 API Token 失败");
    } finally {
      setLoadingTokens(false);
    }
  }, [canAdminRead, statusFilter, viewer.userId]);

  useEffect(() => {
    void loadTokens();
  }, [loadTokens]);

  const filteredTokens = useMemo(() => {
    const keyword = keywordInput.trim().toLowerCase();

    return tokens.filter((item) => {
      if (statusFilter === "active" && item.revokedAt) {
        return false;
      }
      if (statusFilter === "revoked" && !item.revokedAt) {
        return false;
      }

      if (!keyword) {
        return true;
      }

      return (
        item.label.toLowerCase().includes(keyword) ||
        item.tokenPrefix.toLowerCase().includes(keyword)
      );
    });
  }, [keywordInput, statusFilter, tokens]);

  function resetCreateForm() {
    setCreateUserId(viewer.userId);
    setCreateLabel("");
    setCreateScopes(["runs.read", "data.read", "download.read", "chat"]);
  }

  function closeCreateSheet() {
    setCreateSheetOpen(false);
    resetCreateForm();
  }

  function toggleScope(scope: OpenApiScope, checked: boolean) {
    setCreateScopes((prev) => {
      if (checked) {
        return prev.includes(scope) ? prev : [...prev, scope];
      }
      return prev.filter((item) => item !== scope);
    });
  }

  async function handleCreateToken() {
    if (!createUserId.trim()) {
      toast.error("请选择归属用户");
      return;
    }

    const label = createLabel.trim();
    if (!label) {
      toast.error("请输入 Token 标签");
      return;
    }

    if (createScopes.length === 0) {
      toast.error("请至少选择一个 scope");
      return;
    }

    setCreatingToken(true);
    try {
      const payload = await requestJson<CreateApiTokenPayload>("/api/admin/api-tokens", {
        method: "POST",
        body: JSON.stringify({
          userId: createUserId,
          label,
          scopes: createScopes,
        }),
      });

      setFreshToken({
        token: payload.token,
        tokenPrefix: payload.item.tokenPrefix,
        userName: viewer.name || "-",
        label: payload.item.label,
      });

      toast.success("API Token 创建成功");
      closeCreateSheet();
      await loadTokens();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建 API Token 失败");
    } finally {
      setCreatingToken(false);
    }
  }

  async function handleCopyFreshToken() {
    if (!freshToken?.token) {
      return;
    }

    try {
      await navigator.clipboard.writeText(freshToken.token);
      toast.success("Token 已复制");
    } catch {
      toast.error("复制失败，请手动复制");
    }
  }

  async function handleCopyTokenById(tokenId: string) {
    setCopyingTokenId(tokenId);
    try {
      const payload = await requestJson<ApiTokenDetailPayload>(
        `/api/admin/api-tokens/${tokenId}`
      );
      await navigator.clipboard.writeText(payload.token);
      toast.success("Token 已复制");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "复制 Token 失败");
    } finally {
      setCopyingTokenId(null);
    }
  }

  async function handleRevokeToken() {
    if (!revokeTarget) {
      return;
    }

    setRevokingTokenId(revokeTarget.id);
    try {
      await requestJson<{ tokenId: string; revoked: boolean }>(
        `/api/admin/api-tokens/${revokeTarget.id}`,
        {
          method: "DELETE",
        }
      );
      toast.success("Token 已吊销");
      setRevokeTarget(null);
      await loadTokens();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "吊销 Token 失败");
    } finally {
      setRevokingTokenId(null);
    }
  }

  if (!canAdminRead) {
    return (
      <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
        <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground shadow-sm">
            当前账号没有管理查看权限，无法访问密钥管理页面。
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto space-y-4 px-4 py-6 sm:px-6 lg:px-8">
        {freshToken ? (
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <IconShield className="h-4 w-4 text-primary" />
                新 Token 已生成
              </div>
              <Button type="button" variant="ghost" size="icon" onClick={() => setFreshToken(null)}>
                <IconX className="h-4 w-4" />
              </Button>
            </div>
            <div className="rounded-md border bg-background px-3 py-2 font-mono text-xs text-foreground">
              {freshToken.token}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>用户：{freshToken.userName}</span>
              <span>标签：{freshToken.label}</span>
              <span>前缀：{freshToken.tokenPrefix}</span>
            </div>
            <div className="mt-3">
              <Button type="button" size="sm" variant="outline" onClick={() => void handleCopyFreshToken()}>
                <IconCopy data-icon="inline-start" />
                复制 Token
              </Button>
            </div>
          </div>
        ) : null}

        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <IconFilter className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">密钥管理</span>
                <Badge variant="secondary" className="ml-1 text-xs">
                  共 {filteredTokens.length} 条
                </Badge>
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
                  disabled={loadingTokens}
                  onClick={() => void loadTokens()}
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
                  onClick={() => setCreateSheetOpen(true)}
                >
                  <IconPlus data-icon="inline-start" />
                  新增 Token
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-80 md:max-w-160">
                <IconKey className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={keywordInput}
                  onChange={(event) => setKeywordInput(event.target.value)}
                  placeholder="搜索标签 / 前缀"
                  className="border-border/80 pl-9"
                />
              </div>

              <div className="w-full md:w-44">
                <Select
                  value={statusFilter}
                  onValueChange={(value) => setStatusFilter((value || "active") as StatusFilter)}
                >
                  <SelectTrigger className="w-full border-border/80 px-3">
                    <span className="flex-1 text-left">
                      {statusFilter === "active"
                        ? "仅可用"
                        : statusFilter === "revoked"
                          ? "仅已吊销"
                          : "全部状态"}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">仅可用</SelectItem>
                    <SelectItem value="revoked">仅已吊销</SelectItem>
                    <SelectItem value="all">全部状态</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {hasFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="清除筛选"
                  className="size-8 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                  onClick={() => {
                    setStatusFilter("active");
                    setKeywordInput("");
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
                    归属用户
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    标签
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Scopes
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Token 前缀
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    最近使用
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    状态
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    创建时间
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredTokens.map((item) => {
                  const active = isActiveToken(item);
                  const revokingThis = revokingTokenId === item.id;

                  return (
                    <tr key={item.id} className="transition-colors hover:bg-muted/50">
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm text-foreground">
                        <div className="flex flex-col">
                          <span className="font-medium">{item.userName || "-"}</span>
                          <span className="text-xs text-muted-foreground">{item.userEmail || "-"}</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">{item.label}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">
                        <div className="flex flex-wrap gap-1.5">
                          {item.scopes.map((scope) => (
                            <Badge key={`${item.id}-${scope}`} variant="outline" className="text-[11px]">
                              {scopeLabelMap[scope] ?? scope}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-foreground">
                        {item.tokenPrefix}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground">
                        {item.lastUsedAt ? formatDateTime(item.lastUsedAt) : "-"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs">
                        <Badge
                          variant="outline"
                          className={
                            active
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                              : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                          }
                        >
                          {tokenStatusLabel(item)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground">
                        {formatDateTime(item.createdAt)}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div
                          data-slot="button-group"
                          className="inline-flex items-center overflow-hidden rounded-lg border border-border/70"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-none"
                            disabled={copyingTokenId === item.id || !item.isOwner}
                            title={item.isOwner ? "复制 Token" : "仅本人可复制"}
                            onClick={() => void handleCopyTokenById(item.id)}
                          >
                            <IconCopy data-icon="inline-start" />
                            {!item.isOwner
                              ? "仅本人可复制"
                              : copyingTokenId === item.id
                                ? "复制中..."
                                : "复制Token"}
                          </Button>
                          <span className="h-3.5 w-px bg-border/80" />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-none text-destructive hover:bg-destructive/10 hover:text-destructive"
                            disabled={!active || Boolean(revokingTokenId)}
                            onClick={() => setRevokeTarget(item)}
                          >
                            <IconTrash data-icon="inline-start" />
                            {revokingThis ? "吊销中..." : "吊销"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filteredTokens.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center" colSpan={8}>
                      <div className="flex flex-col items-center gap-3">
                        <IconKey className="h-12 w-12 text-muted-foreground/50" />
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {loadingTokens ? "数据加载中..." : "暂无 Token 数据"}
                          </p>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Sheet open={createSheetOpen} onOpenChange={(open) => (open ? setCreateSheetOpen(true) : closeCreateSheet())}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>新增 API Token</SheetTitle>
            <SheetDescription>为当前登录用户创建 PAT，明文 Token 仅创建后展示一次。</SheetDescription>
          </SheetHeader>

          <div className="space-y-4 px-4 pb-4">
            <div className="space-y-1.5">
              <Label htmlFor="apiTokenUser">归属用户</Label>
              <Input id="apiTokenUser" value={`${viewer.name}（${viewer.email || "-"}）`} disabled />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="apiTokenLabel">Token 标签</Label>
              <Input
                id="apiTokenLabel"
                value={createLabel}
                onChange={(event) => setCreateLabel(event.target.value)}
                placeholder="例如：第三方报表同步"
              />
            </div>

            <div className="space-y-2">
              <Label>Scopes</Label>
              <div className="space-y-2 rounded-md border p-3">
                {scopeOptions.map((scope) => {
                  const checked = createScopes.includes(scope.value);

                  return (
                    <label
                      key={scope.value}
                      className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1 hover:bg-muted/50"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) => toggleScope(scope.value, value === true)}
                      />
                      <span className="space-y-0.5 text-sm">
                        <span className="flex items-center gap-1 font-medium text-foreground">
                          {scope.label}
                          {checked ? <IconCheck className="h-3.5 w-3.5 text-emerald-600" /> : null}
                        </span>
                        <span className="block text-xs text-muted-foreground">{scope.description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <SheetFooter>
            <Button type="button" variant="outline" onClick={closeCreateSheet}>
              取消
            </Button>
            <Button type="button" disabled={creatingToken} onClick={() => void handleCreateToken()}>
              {creatingToken ? "创建中..." : "确认创建"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setRevokeTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认吊销该 Token？</AlertDialogTitle>
            <AlertDialogDescription>
              {revokeTarget
                ? `将吊销 ${revokeTarget.userName} 的 Token「${revokeTarget.label}」。吊销后立即失效，无法恢复。`
                : "吊销后立即失效，无法恢复。"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(revokingTokenId)}>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={Boolean(revokingTokenId)}
              onClick={(event) => {
                event.preventDefault();
                void handleRevokeToken();
              }}
            >
              {revokingTokenId ? "吊销中..." : "确认吊销"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
