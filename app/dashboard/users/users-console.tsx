"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  IconCopy,
  IconEdit,
  IconFilter,
  IconKey,
  IconPlus,
  IconSearch,
  IconTrash,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { parseAsInteger, parseAsString, parseAsStringEnum, useQueryStates } from "nuqs";
import { toast } from "sonner";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useDashboardViewer } from "@/components/dashboard-viewer-provider";
import { DeviceIndicator } from "@/components/device-indicator";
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
  generateStrongPassword,
  PASSWORD_COMPLEXITY_HINT,
  validatePasswordPolicy,
} from "@/lib/password-policy";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type SimplifiedRoleType =
  | "ADMIN"
  | "DEMO_OPERATOR"
  | "SCHOOL_ADMIN"
  | "COLLEGE_ADMIN";
type LoginType = "LOCAL" | "SSO";
type AuthMethod = "local" | "sso";

type CollegeOption = {
  collegeCode: string;
  collegeName: string;
};

type UserListItem = {
  id: string;
  name: string;
  email: string;
  stableId: string | null;
  collegeScopes: string[];
  authMethods: AuthMethod[];
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
  roles: {
    code: string;
    name: string;
  }[];
};

type ViewerSession = {
  id: string;
  userId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  updatedAt: string;
};

type UsersPayload = {
  items: UserListItem[];
  viewerSession?: ViewerSession | null;
  facets?: {
    collegeOptions?: CollegeOption[];
  };
  paging: {
    page: number;
    pageSize: number;
    total: number;
  };
};

type UserEditorMode = "create" | "edit" | null;

type UserEditorForm = {
  name: string;
  email: string;
  stableId: string;
  loginType: LoginType;
  roleType: SimplifiedRoleType;
  collegeScopes: string[];
  password: string;
};

const roleOptions: { value: SimplifiedRoleType; label: string }[] = [
  { value: "ADMIN", label: "系统管理员" },
  { value: "DEMO_OPERATOR", label: "演示运营" },
  { value: "SCHOOL_ADMIN", label: "校级管理员" },
  { value: "COLLEGE_ADMIN", label: "学院管理员" },
];

const roleFilterValues = [
  "all",
  ...roleOptions.map((option) => option.value),
] as const;
type RoleFilter = (typeof roleFilterValues)[number];

const PAGINATION_WINDOW = 5;

function roleLabel(roleType: SimplifiedRoleType) {
  if (roleType === "ADMIN") {
    return "系统管理员";
  }
  if (roleType === "DEMO_OPERATOR") {
    return "演示运营";
  }
  if (roleType === "COLLEGE_ADMIN") {
    return "学院管理员";
  }
  return "校级管理员";
}

function roleTypeFromUser(user: UserListItem): SimplifiedRoleType {
  if (user.roles.some((role) => role.code === "ADMIN")) {
    return "ADMIN";
  }
  if (user.roles.some((role) => role.code === "FUNDING_STAFF")) {
    return "DEMO_OPERATOR";
  }
  if (
    user.roles.some((role) => role.code === "SCHOOL_ADMIN" || role.code === "AUDITOR")
  ) {
    return "SCHOOL_ADMIN";
  }
  if (
    user.roles.some((role) => role.code === "COLLEGE_ADMIN" || role.code === "COUNSELOR")
  ) {
    return "COLLEGE_ADMIN";
  }
  return "SCHOOL_ADMIN";
}

function loginTypeFromUser(user: UserListItem): LoginType {
  if (user.authMethods.includes("sso") && !user.authMethods.includes("local")) {
    return "SSO";
  }
  return "LOCAL";
}

function loginMethodLabel(user: UserListItem) {
  if (user.authMethods.includes("local") && user.authMethods.includes("sso")) {
    return "本地 + SSO";
  }
  if (user.authMethods.includes("sso")) {
    return "仅 SSO";
  }
  return "仅本地";
}

function displayDate(value?: string | null) {
  return formatDateTimeInAppTimezone(value);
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

function createInitialUserForm(): UserEditorForm {
  return {
    name: "",
    email: "",
    stableId: "",
    loginType: "LOCAL",
    roleType: "SCHOOL_ADMIN",
    collegeScopes: [],
    password: "",
  };
}

export function UsersConsole() {
  const viewer = useDashboardViewer();
  const isAdmin = viewer.roleCodes.includes("ADMIN");
  const canAdminRead = isAdmin || viewer.roleCodes.includes("FUNDING_STAFF");

  const [queryFilters, setQueryFilters] = useQueryStates(
    {
      keyword: parseAsString.withDefault(""),
      roleType: parseAsStringEnum([...roleFilterValues]).withDefault("all"),
      page: parseAsInteger.withDefault(1),
    },
    {
      history: "replace",
    }
  );

  const [loadingUsers, setLoadingUsers] = useState(false);
  const [users, setUsers] = useState<UserListItem[]>([]);
  const [collegeOptions, setCollegeOptions] = useState<CollegeOption[]>([]);
  const [viewerSession, setViewerSession] = useState<ViewerSession | null>(null);
  const [paging, setPaging] = useState({
    page: 1,
    pageSize: 10,
    total: 0,
  });

  const [savingUser, setSavingUser] = useState(false);
  const [userEditorMode, setUserEditorMode] = useState<UserEditorMode>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userForm, setUserForm] = useState<UserEditorForm>(() => createInitialUserForm());

  const [resettingPassword, setResettingPassword] = useState(false);
  const [resetPasswordTarget, setResetPasswordTarget] = useState<UserListItem | null>(
    null
  );
  const [deleteUserTarget, setDeleteUserTarget] = useState<UserListItem | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState("");
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);

  const [keywordInput, setKeywordInput] = useState(queryFilters.keyword);
  const debouncedKeyword = useDebouncedValue(keywordInput, 350);

  useEffect(() => {
    setKeywordInput(queryFilters.keyword);
  }, [queryFilters.keyword]);

  useEffect(() => {
    const normalizedKeyword = debouncedKeyword.trim().slice(0, 64);
    if (normalizedKeyword !== keywordInput.trim().slice(0, 64)) {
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

  const loadUsers = useCallback(async () => {
    if (!canAdminRead) {
      return;
    }

    setLoadingUsers(true);
    try {
      const search = new URLSearchParams({
        page: String(queryFilters.page),
        pageSize: String(paging.pageSize),
      });

      if (queryFilters.keyword.trim()) {
        search.set("keyword", queryFilters.keyword.trim());
      }
      if (queryFilters.roleType !== "all") {
        search.set("roleType", queryFilters.roleType);
      }

      const payload = await requestJson<UsersPayload>(`/api/admin/users?${search.toString()}`);
      setUsers(
        payload.items.map((item) => ({
          ...item,
          stableId: item.stableId || null,
          authMethods:
            Array.isArray(item.authMethods) && item.authMethods.length > 0
              ? item.authMethods
              : ["local"],
        }))
      );
      setCollegeOptions(
        Array.isArray(payload.facets?.collegeOptions)
          ? payload.facets.collegeOptions
              .map((item) => ({
                collegeCode: item.collegeCode,
                collegeName: item.collegeName,
              }))
              .filter((item) => item.collegeCode.trim().length > 0)
          : []
      );
      setViewerSession(payload.viewerSession ?? null);
      setPaging(payload.paging);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载用户列表失败");
    } finally {
      setLoadingUsers(false);
    }
  }, [canAdminRead, queryFilters.keyword, queryFilters.page, queryFilters.roleType, paging.pageSize]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const totalPages = useMemo(() => {
    return Math.max(1, Math.ceil(paging.total / paging.pageSize));
  }, [paging.pageSize, paging.total]);

  const pageNumbers = useMemo(
    () => buildPaginationPages(queryFilters.page, totalPages),
    [queryFilters.page, totalPages]
  );

  function closeUserEditor() {
    setUserEditorMode(null);
    setEditingUserId(null);
    setUserForm(createInitialUserForm());
  }

  function openCreateUserEditor() {
    setUserEditorMode("create");
    setEditingUserId(null);
    setUserForm(createInitialUserForm());
  }

  function openEditUserEditor(user: UserListItem) {
    setUserEditorMode("edit");
    setEditingUserId(user.id);
    setUserForm({
      name: user.name || "",
      email: user.email || "",
      stableId: user.stableId || "",
      loginType: loginTypeFromUser(user),
      roleType: roleTypeFromUser(user),
      collegeScopes: Array.isArray(user.collegeScopes) ? user.collegeScopes : [],
      password: "",
    });
  }

  async function handleSaveUser() {
    const name = userForm.name.trim();
    const email = userForm.email.trim().toLowerCase();
    const stableId = userForm.stableId.trim();
    const password = userForm.password.trim();
    const normalizedCollegeScopes = Array.from(
      new Set(userForm.collegeScopes.map((item) => item.trim()).filter(Boolean))
    );
    const isCreate = userEditorMode === "create";
    const isSsoCreate = isCreate && userForm.loginType === "SSO";

    if (!name) {
      toast.error("请输入姓名");
      return;
    }
    if (!isSsoCreate && !email) {
      toast.error("请输入邮箱");
      return;
    }
    if (isSsoCreate && !stableId) {
      toast.error("请输入 SSO Stable ID");
      return;
    }
    if (isCreate && !isSsoCreate) {
      const policyResult = validatePasswordPolicy(password);
      if (!policyResult.isValid) {
        toast.error(policyResult.message);
        return;
      }
    }
    if (userForm.roleType === "COLLEGE_ADMIN" && normalizedCollegeScopes.length === 0) {
      toast.error("请至少选择一个学院范围");
      return;
    }

    setSavingUser(true);
    try {
      if (userEditorMode === "create") {
        await requestJson("/api/admin/users", {
          method: "POST",
          body: JSON.stringify({
            name,
            email: isSsoCreate ? undefined : email,
            password: isSsoCreate ? undefined : password,
            stableId: isSsoCreate ? stableId : undefined,
            loginType: userForm.loginType,
            roleType: userForm.roleType,
            collegeScopes:
              userForm.roleType === "COLLEGE_ADMIN" ? normalizedCollegeScopes : [],
          }),
        });
        toast.success("用户已创建");
      } else if (userEditorMode === "edit" && editingUserId) {
        await requestJson(`/api/admin/users/${editingUserId}`, {
          method: "PATCH",
          body: JSON.stringify({
            name,
            email,
            roleType: userForm.roleType,
            collegeScopes:
              userForm.roleType === "COLLEGE_ADMIN" ? normalizedCollegeScopes : [],
          }),
        });
        toast.success("用户已更新");
      }

      closeUserEditor();
      await loadUsers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存用户失败");
    } finally {
      setSavingUser(false);
    }
  }

  function closeResetPasswordSheet() {
    setResetPasswordTarget(null);
    setResetPasswordValue("");
    setResetPasswordConfirm("");
  }

  function openResetPasswordSheet(user: UserListItem) {
    setResetPasswordTarget(user);
    const generated = generateStrongPassword(12);
    setResetPasswordValue(generated);
    setResetPasswordConfirm(generated);
  }

  function handleGenerateCreateUserPassword() {
    setUserForm((prev) => ({
      ...prev,
      password: generateStrongPassword(12),
    }));
  }

  async function handleResetUserPassword() {
    if (!resetPasswordTarget) {
      return;
    }

    const nextPassword = resetPasswordValue.trim();
    const confirmPassword = resetPasswordConfirm.trim();

    if (!nextPassword) {
      toast.error("请输入新密码");
      return;
    }
    const policyResult = validatePasswordPolicy(nextPassword);
    if (!policyResult.isValid) {
      toast.error(policyResult.message);
      return;
    }
    if (nextPassword !== confirmPassword) {
      toast.error("两次输入的新密码不一致");
      return;
    }

    setResettingPassword(true);
    try {
      await requestJson(`/api/admin/users/${resetPasswordTarget.id}/password`, {
        method: "PUT",
        body: JSON.stringify({
          newPassword: nextPassword,
          revokeSessions: true,
        }),
      });

      setResetPasswordValue(nextPassword);
      setResetPasswordConfirm(nextPassword);
      toast.success(`已重置 ${resetPasswordTarget.name} 的密码，可一键复制账号和密码`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重置密码失败");
    } finally {
      setResettingPassword(false);
    }
  }

  async function handleCopyResetPasswordOnly() {
    const password = resetPasswordValue.trim();
    if (!password) {
      toast.error("当前没有可复制的密码");
      return;
    }

    try {
      await navigator.clipboard.writeText(password);
      toast.success("密码已复制");
    } catch {
      toast.error("复制失败，请手动复制");
    }
  }

  async function handleCopyResetCredentials() {
    if (!resetPasswordTarget) {
      toast.error("请先选择重置目标用户");
      return;
    }

    const password = resetPasswordValue.trim();
    if (!password) {
      toast.error("请先输入或生成密码");
      return;
    }

    const textToCopy = `账号：${resetPasswordTarget.email}\n密码：${password}`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      toast.success("账号和密码已复制");
    } catch {
      toast.error("复制失败，请手动复制");
    }
  }

  async function handleCopyCreateUserCredentials() {
    if (userEditorMode !== "create") {
      return;
    }
    if (userForm.loginType === "SSO") {
      toast.error("SSO 预授权用户不需要复制本地账号密码");
      return;
    }

    const email = userForm.email.trim().toLowerCase();
    const password = userForm.password.trim();

    if (!email) {
      toast.error("请先填写邮箱");
      return;
    }
    if (!password) {
      toast.error("请先输入或生成初始密码");
      return;
    }

    const textToCopy = `账号：${email}\n密码：${password}`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      toast.success("账号和初始密码已复制");
    } catch {
      toast.error("复制失败，请手动复制");
    }
  }

  function handleDeleteUser(user: UserListItem) {
    if (roleTypeFromUser(user) === "ADMIN") {
      toast.error("系统管理员不可删除");
      return;
    }
    setDeleteUserTarget(user);
  }

  async function handleConfirmDeleteUser() {
    if (!deleteUserTarget) {
      return;
    }

    const target = deleteUserTarget;
    setDeletingUserId(target.id);
    try {
      await requestJson(`/api/admin/users/${target.id}`, {
        method: "DELETE",
      });

      toast.success("用户已删除");
      setDeleteUserTarget(null);
      if (users.length === 1 && queryFilters.page > 1) {
        await setQueryFilters({
          page: queryFilters.page - 1,
        });
      } else {
        await loadUsers();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除用户失败");
    } finally {
      setDeletingUserId(null);
    }
  }

  const hasActiveFilters = Boolean(keywordInput.trim() || queryFilters.roleType !== "all");

  const paginationButtonClass =
    "inline-flex h-7 items-center justify-center gap-1 rounded-[min(var(--radius-md),12px)] border border-border bg-background px-2.5 text-[0.8rem] font-medium text-foreground transition hover:bg-muted";
  const pageNumberButtonClass =
    "inline-flex size-7 items-center justify-center rounded-md text-sm font-medium transition";

  if (!canAdminRead) {
    return (
      <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
        <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground shadow-sm">
            当前账号没有管理查看权限，无法访问用户管理页面。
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
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <IconFilter className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">用户管理</span>
                {hasActiveFilters ? (
                  <Badge variant="secondary" className="ml-1 text-xs">
                    已筛选
                  </Badge>
                ) : null}
              </div>
              <Button type="button" size="sm" onClick={openCreateUserEditor}>
                <IconPlus data-icon="inline-start" />
                新增用户
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-80 md:max-w-160">
                <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="userKeyword"
                  value={keywordInput}
                  onChange={(event) => setKeywordInput(event.target.value)}
                  placeholder="搜索姓名/邮箱/SSO标识"
                  className="border-border/80 pl-9"
                />
              </div>

              <div className="w-full md:w-48">
                <Select
                  value={queryFilters.roleType}
                  onValueChange={(value) =>
                    void setQueryFilters({
                      roleType: (value || "all") as RoleFilter,
                      page: 1,
                    })
                  }
                >
                  <SelectTrigger id="userRoleFilter" className="w-full border-border/80 px-3">
                    <span className="flex-1 text-left">
                      {queryFilters.roleType === "all"
                        ? "全部角色"
                        : roleLabel(queryFilters.roleType)}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部角色</SelectItem>
                    {roleOptions.map((role) => (
                      <SelectItem key={role.value} value={role.value}>
                        {role.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="清除筛选"
                  className="size-8 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                  onClick={() => {
                    setKeywordInput("");
                    void setQueryFilters({
                      keyword: "",
                      roleType: "all",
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
                    姓名
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    邮箱
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    当前角色
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    登录方式
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    SSO标识
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    登录验证
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    创建时间
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    当前设备
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {users.map((user) => {
                  const currentRole = roleTypeFromUser(user);
                  const isSystemAdmin = currentRole === "ADMIN";
                  const deletingThisUser = deletingUserId === user.id;
                  const isCurrentViewer = viewerSession?.userId === user.id;
                  const hasLocalLogin = user.authMethods.includes("local");

                  return (
                    <tr key={user.id} className="transition-colors hover:bg-muted/50">
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm font-medium text-foreground">
                        {user.name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                        {user.email}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-xs">
                        <Badge variant="outline">{roleLabel(currentRole)}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-xs">
                        <Badge variant="secondary">{loginMethodLabel(user)}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-xs text-foreground">
                        {user.stableId || "-"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-xs">
                        {user.authMethods.includes("sso") &&
                        !user.authMethods.includes("local") ? (
                          <Badge variant="outline">SSO 准入</Badge>
                        ) : (
                          <Badge variant={user.emailVerified ? "secondary" : "outline"}>
                            {user.emailVerified ? "已验证" : "未验证"}
                          </Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">
                        {displayDate(user.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">
                        {isCurrentViewer ? (
                          <DeviceIndicator
                            userAgent={viewerSession?.userAgent}
                            ip={viewerSession?.ipAddress}
                          />
                        ) : (
                          "-"
                        )}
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
                            disabled={Boolean(deletingUserId)}
                            onClick={() => openEditUserEditor(user)}
                          >
                            <IconEdit data-icon="inline-start" />
                            编辑用户
                          </Button>
                          <span className="h-3.5 w-px bg-border/80" />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-none"
                            disabled={Boolean(deletingUserId)}
                            onClick={() => openResetPasswordSheet(user)}
                          >
                            <IconKey data-icon="inline-start" />
                            {hasLocalLogin ? "重置密码" : "设置本地密码"}
                          </Button>
                          <span className="h-3.5 w-px bg-border/80" />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-none text-destructive hover:bg-destructive/10 hover:text-destructive"
                            disabled={isSystemAdmin || Boolean(deletingUserId)}
                            title={isSystemAdmin ? "系统管理员不可删除" : undefined}
                            onClick={() => handleDeleteUser(user)}
                          >
                            <IconTrash data-icon="inline-start" />
                            {deletingThisUser ? "删除中..." : "删除用户"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {users.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center" colSpan={9}>
                      <div className="flex flex-col items-center gap-3">
                        <IconUsers className="h-12 w-12 text-muted-foreground/50" />
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {loadingUsers ? "数据加载中..." : "暂无用户数据"}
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
                disabled={queryFilters.page <= 1 || loadingUsers}
                onClick={() =>
                  void setQueryFilters({
                    page: Math.max(1, queryFilters.page - 1),
                  })
                }
              >
                上一页
              </Button>
              <div className="flex items-center gap-1">
                {pageNumbers.map((pageNumber) => (
                  <Button
                    type="button"
                    key={pageNumber}
                    size="sm"
                    variant={pageNumber === queryFilters.page ? "default" : "ghost"}
                    className={pageNumberButtonClass}
                    disabled={loadingUsers}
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
                disabled={queryFilters.page >= totalPages || loadingUsers}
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

      <Sheet
        open={userEditorMode !== null}
        onOpenChange={(open) => {
          if (!open) {
            closeUserEditor();
          }
        }}
      >
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{userEditorMode === "create" ? "新增用户" : "编辑用户"}</SheetTitle>
            <SheetDescription>
              {userEditorMode === "create"
                ? userForm.loginType === "SSO"
                  ? "SSO 预授权仅需姓名、角色和 Stable ID。"
                  : "创建后可在列表中继续重置密码和调整权限。"
                : "可修改姓名、邮箱和角色。"}
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-4 px-4 pb-4">
            <div className="space-y-1.5">
              <Label htmlFor="userEditorName">姓名</Label>
              <Input
                id="userEditorName"
                value={userForm.name}
                onChange={(event) =>
                  setUserForm((prev) => ({
                    ...prev,
                    name: event.target.value,
                  }))
                }
                placeholder="请输入姓名"
              />
            </div>

            {userEditorMode === "create" ? (
              <div className="space-y-1.5">
                <Label htmlFor="userEditorLoginType">登录方式</Label>
                <Select
                  value={userForm.loginType}
                  onValueChange={(value) =>
                    setUserForm((prev) => ({
                      ...prev,
                      loginType: (value || "LOCAL") as LoginType,
                    }))
                  }
                >
                  <SelectTrigger id="userEditorLoginType" className="h-9 w-full">
                    <span className="flex-1 text-left">
                      {userForm.loginType === "SSO" ? "SSO 预授权" : "本地账号密码"}
                    </span>
                  </SelectTrigger>
                  <SelectContent side="bottom" sideOffset={6} align="start">
                    <SelectItem value="LOCAL">本地账号密码</SelectItem>
                    <SelectItem value="SSO">SSO 预授权</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="userEditorEmail">邮箱</Label>
              <Input
                id="userEditorEmail"
                type="email"
                value={userForm.email}
                onChange={(event) =>
                  setUserForm((prev) => ({
                    ...prev,
                    email: event.target.value,
                  }))
                }
                placeholder={
                  userEditorMode === "create" && userForm.loginType === "SSO"
                    ? "SSO 用户自动生成占位邮箱"
                    : "user@example.com"
                }
                disabled={userEditorMode === "create" && userForm.loginType === "SSO"}
              />
            </div>

            {userEditorMode === "create" && userForm.loginType === "SSO" ? (
              <div className="space-y-1.5">
                <Label htmlFor="userEditorStableId">SSO Stable ID</Label>
                <Input
                  id="userEditorStableId"
                  value={userForm.stableId}
                  onChange={(event) =>
                    setUserForm((prev) => ({
                      ...prev,
                      stableId: event.target.value,
                    }))
                  }
                  placeholder="例如：T20250001"
                />
                <p className="text-xs text-muted-foreground">
                  仅录入统一账号标识（Stable ID），无需预设邮箱和密码。
                </p>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="userEditorRole">角色</Label>
              <Select
                value={userForm.roleType}
                onValueChange={(value) =>
                  setUserForm((prev) => ({
                    ...prev,
                    roleType: (value || "SCHOOL_ADMIN") as SimplifiedRoleType,
                    collegeScopes:
                      (value || "SCHOOL_ADMIN") === "COLLEGE_ADMIN"
                        ? prev.collegeScopes
                        : [],
                  }))
                }
              >
                <SelectTrigger id="userEditorRole" className="w-full">
                  <span className="flex-1 text-left">{roleLabel(userForm.roleType)}</span>
                </SelectTrigger>
                <SelectContent>
                  {roleOptions.map((role) => (
                    <SelectItem key={role.value} value={role.value}>
                      {role.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {userForm.roleType === "COLLEGE_ADMIN" ? (
              <div className="space-y-2">
                <Label>学院范围（可多选）</Label>
                <div className="max-h-44 space-y-2 overflow-y-auto rounded-md border p-2">
                  {collegeOptions.length === 0 ? (
                    <p className="text-xs text-muted-foreground">暂无可选学院，请先同步学生数据。</p>
                  ) : (
                    collegeOptions.map((option) => {
                      const checked = userForm.collegeScopes.includes(option.collegeCode);
                      return (
                        <label
                          key={option.collegeCode}
                          className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-muted/50"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(nextChecked) =>
                              setUserForm((prev) => {
                                const exists = prev.collegeScopes.includes(option.collegeCode);
                                if (nextChecked === true && !exists) {
                                  return {
                                    ...prev,
                                    collegeScopes: [...prev.collegeScopes, option.collegeCode],
                                  };
                                }
                                if (nextChecked !== true && exists) {
                                  return {
                                    ...prev,
                                    collegeScopes: prev.collegeScopes.filter(
                                      (item) => item !== option.collegeCode
                                    ),
                                  };
                                }
                                return prev;
                              })
                            }
                          />
                          <span className="text-sm text-foreground">
                            {option.collegeName || option.collegeCode}
                          </span>
                          <span className="text-xs text-muted-foreground">({option.collegeCode})</span>
                        </label>
                      );
                    })
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  学院管理员仅能查看所选学院的学生、消费与最新成功批次数据。
                </p>
              </div>
            ) : null}

            {userEditorMode === "create" && userForm.loginType === "LOCAL" ? (
              <div className="space-y-1.5">
                <Label htmlFor="userEditorPassword">初始密码</Label>
                <Input
                  id="userEditorPassword"
                  type="text"
                  value={userForm.password}
                  onChange={(event) =>
                    setUserForm((prev) => ({
                      ...prev,
                      password: event.target.value,
                    }))
                  }
                  placeholder={PASSWORD_COMPLEXITY_HINT}
                  autoComplete="off"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleGenerateCreateUserPassword}
                  >
                    生成随机密码
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleCopyCreateUserCredentials()}
                  >
                    <IconCopy data-icon="inline-start" />
                    一键复制账号+密码
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  密码要求：{PASSWORD_COMPLEXITY_HINT}
                </p>
              </div>
            ) : null}
          </div>

          <SheetFooter>
            <Button type="button" variant="outline" onClick={closeUserEditor}>
              取消
            </Button>
            <Button
              type="button"
              disabled={savingUser || userEditorMode === null}
              onClick={() => void handleSaveUser()}
            >
              {savingUser
                ? "保存中..."
                : userEditorMode === "create"
                ? "确认新增"
                : "确认更新"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet
        open={Boolean(resetPasswordTarget)}
        onOpenChange={(open) => {
          if (!open) {
            closeResetPasswordSheet();
          }
        }}
      >
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>重置用户密码</SheetTitle>
            <SheetDescription>
              {resetPasswordTarget
                ? `正在重置 ${resetPasswordTarget.name}（${resetPasswordTarget.email}）的登录密码。`
                : "请选择要重置密码的用户。"}
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-4 px-4 pb-4">
            <div className="space-y-1.5">
              <Label htmlFor="adminResetPassword">新密码</Label>
              <Input
                id="adminResetPassword"
                type="text"
                value={resetPasswordValue}
                onChange={(event) => setResetPasswordValue(event.target.value)}
                placeholder={PASSWORD_COMPLEXITY_HINT}
                autoComplete="off"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="adminResetPasswordConfirm">确认新密码</Label>
              <Input
                id="adminResetPasswordConfirm"
                type="text"
                value={resetPasswordConfirm}
                onChange={(event) => setResetPasswordConfirm(event.target.value)}
                placeholder="请再次输入新密码"
                autoComplete="off"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const generated = generateStrongPassword(12);
                  setResetPasswordValue(generated);
                  setResetPasswordConfirm(generated);
                }}
              >
                生成随机密码
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!resetPasswordValue.trim()}
                onClick={() => void handleCopyResetPasswordOnly()}
              >
                <IconCopy data-icon="inline-start" />
                一键复制密码
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!resetPasswordTarget || !resetPasswordValue.trim()}
                onClick={() => void handleCopyResetCredentials()}
              >
                <IconCopy data-icon="inline-start" />
                一键复制账号+密码
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              提交后将强制目标账号重新登录，建议复制账号和新密码后再通知用户。
            </p>
            <p className="text-xs text-muted-foreground">
              账号默认使用邮箱登录：{resetPasswordTarget?.email || "-"}
            </p>
            <p className="text-xs text-muted-foreground">
              密码要求：{PASSWORD_COMPLEXITY_HINT}
            </p>
          </div>

          <SheetFooter>
            <Button type="button" variant="outline" onClick={closeResetPasswordSheet}>
              取消
            </Button>
            <Button
              type="button"
              disabled={resettingPassword || !resetPasswordTarget}
              onClick={() => void handleResetUserPassword()}
            >
              {resettingPassword ? "提交中..." : "确认重置"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={Boolean(deleteUserTarget)}
        onOpenChange={(open) => {
          if (!open && !deletingUserId) {
            setDeleteUserTarget(null);
          }
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除用户？</AlertDialogTitle>
            <AlertDialogDescription>
              将删除用户“{deleteUserTarget?.name ?? "-"}（
              {deleteUserTarget?.email ?? "-"}）”，操作不可恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(deletingUserId)}>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={!deleteUserTarget || Boolean(deletingUserId)}
              onClick={() => void handleConfirmDeleteUser()}
            >
              {deletingUserId ? "删除中..." : "确认删除"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
