"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  IconDeviceFloppy,
  IconEye,
  IconEyeOff,
  IconKey,
  IconLock,
  IconLogout,
  IconRefresh,
  IconUserCircle,
} from "@tabler/icons-react";
import { toast } from "sonner";

import { DeviceIndicator } from "@/components/device-indicator";
import { useDashboardViewer } from "@/components/dashboard-viewer-provider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { authClient } from "@/lib/auth-client";
import {
  generateStrongPassword,
  PASSWORD_COMPLEXITY_HINT,
  validatePasswordPolicy,
} from "@/lib/password-policy";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";
import { createBotttsAvatar, resolveRoleLabels } from "@/lib/user-presentation";

type SettingsTab = "profile" | "password";

function resolveSettingsTab(tab: string | null, canChangePassword: boolean): SettingsTab {
  if (canChangePassword && tab === "password") {
    return "password";
  }
  return "profile";
}

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type DeviceSession = {
  id: string;
  token: string;
  createdAt: string | Date;
  updatedAt: string | Date;
  expiresAt: string | Date;
  ipAddress?: string | null;
  userAgent?: string | null;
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

export function SettingsConsole() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const viewer = useDashboardViewer();
  const isSsoUser = viewer.loginType === "SSO" || viewer.loginType === "MIXED";
  const canChangePassword = viewer.canChangePassword;
  const stableIdText = viewer.stableId?.trim() || "-";
  const departmentText =
    viewer.departmentName?.trim() || viewer.departmentCode?.trim()
      ? `${viewer.departmentName?.trim() || "-"}${
          viewer.departmentCode?.trim() ? ` (${viewer.departmentCode.trim()})` : ""
        }`
      : "-";
  const identityText = viewer.identityName?.trim() || viewer.identityType?.trim() || "-";

  const [activeTab, setActiveTab] = useState<SettingsTab>(() =>
    resolveSettingsTab(searchParams.get("tab"), canChangePassword)
  );

  const [profileName, setProfileName] = useState(viewer.name || "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [changingPassword, setChangingPassword] = useState(false);
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [revokingSessionToken, setRevokingSessionToken] = useState<string | null>(null);

  useEffect(() => {
    const nextTab = resolveSettingsTab(searchParams.get("tab"), canChangePassword);
    setActiveTab(nextTab);
    if (searchParams.get("tab") === "password" && !canChangePassword) {
      router.replace("/dashboard/settings?tab=profile", { scroll: false });
    }
  }, [canChangePassword, router, searchParams]);

  useEffect(() => {
    setProfileName(viewer.name || "");
  }, [viewer.name]);

  const roleTags = useMemo(() => {
    const labels = resolveRoleLabels(viewer.roleNames, viewer.roleCodes);
    if (labels.length === 0) {
      return ["未分配角色"];
    }

    return labels;
  }, [viewer.roleCodes, viewer.roleNames]);

  const avatarSrc = useMemo(
    () => createBotttsAvatar(`${viewer.stableId || viewer.email}:${viewer.name}`),
    [viewer.email, viewer.name, viewer.stableId]
  );

  const avatarFallback =
    viewer.name
      ?.split("")
      .filter((char) => char.trim().length > 0)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "U";

  const sortedSessions = useMemo(
    () =>
      [...sessions].sort(
        (left, right) =>
          new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()
      ),
    [sessions]
  );

  const loadDeviceSessions = useCallback(async (options: { silent?: boolean } = {}) => {
    const { silent = false } = options;
    if (!silent) {
      setLoadingSessions(true);
    }

    try {
      const [listResult, currentResult] = await Promise.all([
        authClient.listSessions(),
        authClient.getSession(),
      ]);

      if (listResult.error) {
        throw new Error(listResult.error.message || "加载设备会话失败");
      }
      if (currentResult.error) {
        throw new Error(currentResult.error.message || "加载当前会话失败");
      }

      setSessions(Array.isArray(listResult.data) ? (listResult.data as DeviceSession[]) : []);
      setCurrentSessionId(currentResult.data?.session?.id ?? null);
    } catch (error) {
      setSessions([]);
      setCurrentSessionId(null);
      toast.error(error instanceof Error ? error.message : "加载设备会话失败");
    } finally {
      if (!silent) {
        setLoadingSessions(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadDeviceSessions();
  }, [loadDeviceSessions]);

  const handleRevokeDeviceSession = useCallback(
    async (session: DeviceSession) => {
      const isCurrentSession = session.id === currentSessionId;
      setRevokingSessionToken(session.token);

      try {
        if (isCurrentSession) {
          window.location.href = "/api/logout";
          return;
        }

        const revokeResult = await authClient.revokeSession({
          token: session.token,
        });
        if (revokeResult.error) {
          toast.error(revokeResult.error.message || "退出设备失败");
          return;
        }

        toast.success("设备会话已退出");
        await loadDeviceSessions({ silent: true });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "退出设备失败");
      } finally {
        setRevokingSessionToken(null);
      }
    },
    [currentSessionId, loadDeviceSessions]
  );

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSsoUser) {
      toast.error("SSO 用户姓名由统一身份认证维护，不支持手动修改。");
      return;
    }

    const nextName = profileName.trim();
    if (!nextName) {
      toast.error("姓名不能为空");
      return;
    }

    setSavingProfile(true);
    try {
      const { error } = await authClient.updateUser({
        name: nextName,
      });

      if (error) {
        toast.error(error.message || "保存个人信息失败");
        return;
      }

      toast.success("个人信息已更新");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存个人信息失败");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const normalizedCurrentPassword = currentPassword.trim();
    const normalizedNewPassword = newPassword.trim();
    const normalizedConfirmPassword = confirmPassword.trim();

    if (!normalizedCurrentPassword) {
      toast.error("请输入当前密码");
      return;
    }

    const policyResult = validatePasswordPolicy(normalizedNewPassword);
    if (!policyResult.isValid) {
      toast.error(policyResult.message);
      return;
    }
    if (normalizedNewPassword !== normalizedConfirmPassword) {
      toast.error("两次输入的新密码不一致");
      return;
    }

    setChangingPassword(true);
    try {
      await requestJson("/api/account/password", {
        method: "PUT",
        body: JSON.stringify({
          currentPassword: normalizedCurrentPassword,
          newPassword: normalizedNewPassword,
          revokeOtherSessions,
        }),
      });

      toast.success("密码修改成功");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "修改密码失败");
    } finally {
      setChangingPassword(false);
    }
  }

  function handleGeneratePasswordForChange() {
    const generated = generateStrongPassword(12);
    setNewPassword(generated);
    setConfirmPassword(generated);
  }

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            const nextTab = resolveSettingsTab(value, canChangePassword);
            setActiveTab(nextTab);
            router.replace(`/dashboard/settings?tab=${nextTab}`, { scroll: false });
          }}
          className="gap-4"
        >
          <TabsList variant="line">
            <TabsTrigger value="profile">
              <IconUserCircle />
              个人信息
            </TabsTrigger>
            {canChangePassword ? (
              <TabsTrigger value="password">
                <IconLock />
                修改密码
              </TabsTrigger>
            ) : null}
          </TabsList>

          <TabsContent value="profile" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>账户档案</CardTitle>
                <CardDescription>
                  姓名可修改，{isSsoUser ? "StableID、部门与身份信息由统一身份认证同步。" : "邮箱与角色由系统统一治理。"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-3 rounded-xl border bg-muted/20 p-4 sm:flex-row sm:items-center">
                  <div className="inline-flex items-center justify-center rounded-full border border-border/70 bg-card p-1">
                    <Avatar className="size-14 bg-card">
                      <AvatarImage src={avatarSrc} alt={viewer.name || "User Avatar"} />
                      <AvatarFallback>{avatarFallback}</AvatarFallback>
                    </Avatar>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-base font-semibold text-foreground">
                      {viewer.name || "未命名用户"}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {isSsoUser ? `StableID：${stableIdText}` : viewer.email || "-"}
                    </div>
                    {isSsoUser ? (
                      <div className="truncate text-xs text-muted-foreground">
                        部门：{departmentText} · 身份：{identityText}
                      </div>
                    ) : null}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {roleTags.map((label) => (
                        <Badge key={`snapshot-role-${label}`} variant="outline">
                          {label}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>个人信息</CardTitle>
                <CardDescription>
                  只建议修改真实姓名，便于任务审计与协同通知。
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form className="space-y-4" onSubmit={handleSaveProfile}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="profileName">姓名</Label>
                      <Input
                        id="profileName"
                        value={profileName}
                        onChange={(event) => setProfileName(event.target.value)}
                        disabled={savingProfile || isSsoUser}
                        maxLength={64}
                        placeholder={isSsoUser ? "SSO 用户姓名不可修改" : "请输入姓名"}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="profileIdentity">{isSsoUser ? "StableID" : "邮箱"}</Label>
                      <Input
                        id="profileIdentity"
                        value={isSsoUser ? stableIdText : viewer.email || "-"}
                        disabled
                        readOnly
                      />
                    </div>
                  </div>

                  {isSsoUser ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="profileDepartment">部门</Label>
                        <Input id="profileDepartment" value={departmentText} disabled readOnly />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="profileIdentityName">身份</Label>
                        <Input id="profileIdentityName" value={identityText} disabled readOnly />
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-1.5">
                    <Label>角色</Label>
                    <div className="flex flex-wrap gap-2">
                      {roleTags.map((label) => (
                        <Badge key={label} variant="outline">
                          {label}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {!isSsoUser ? (
                    <Button type="submit" disabled={savingProfile}>
                      <IconDeviceFloppy data-icon="inline-start" />
                      {savingProfile ? "保存中..." : "保存个人信息"}
                    </Button>
                  ) : (
                    <div className="text-xs text-muted-foreground">
                      SSO 用户姓名由统一身份认证同步，不可在系统内修改。
                    </div>
                  )}
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>登录设备</CardTitle>
                <CardDescription>显示当前账号的活跃设备，可按设备单独退出登录。</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>在线设备 {sortedSessions.length} 台</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={loadingSessions || revokingSessionToken !== null}
                    onClick={() => void loadDeviceSessions()}
                  >
                    <IconRefresh
                      data-icon="inline-start"
                      className={loadingSessions ? "animate-spin" : undefined}
                    />
                    刷新
                  </Button>
                </div>

                {loadingSessions ? (
                  <div className="rounded-xl border border-dashed bg-muted/20 px-3 py-6 text-center text-sm text-muted-foreground">
                    正在加载设备列表...
                  </div>
                ) : null}

                {!loadingSessions && sortedSessions.length === 0 ? (
                  <div className="rounded-xl border border-dashed bg-muted/20 px-3 py-6 text-center text-sm text-muted-foreground">
                    暂无活跃设备会话
                  </div>
                ) : null}

                {!loadingSessions && sortedSessions.length > 0 ? (
                  <div className="space-y-2">
                    {sortedSessions.map((session) => {
                      const isCurrentSession = session.id === currentSessionId;
                      const isRevoking = revokingSessionToken === session.token;

                      return (
                        <div
                          key={session.id}
                          className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/20 px-3 py-2.5"
                        >
                          <DeviceIndicator userAgent={session.userAgent} ip={session.ipAddress} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                              <span className="font-medium text-foreground">
                                {isCurrentSession ? "当前设备" : "登录设备"}
                              </span>
                              {isCurrentSession ? (
                                <Badge variant="secondary">本机会话</Badge>
                              ) : null}
                            </div>
                            <div className="mt-1 text-xs text-muted-foreground">
                              <span>
                                登录于 {formatDateTimeInAppTimezone(session.createdAt)} · 最近活跃{" "}
                                {formatDateTimeInAppTimezone(session.updatedAt)}
                              </span>
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant={isCurrentSession ? "outline" : "destructive"}
                            disabled={isRevoking || revokingSessionToken !== null}
                            onClick={() => void handleRevokeDeviceSession(session)}
                          >
                            <IconLogout data-icon="inline-start" />
                            {isCurrentSession ? "退出当前设备" : "退出该设备"}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </TabsContent>

          {canChangePassword ? (
            <TabsContent value="password" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>修改密码</CardTitle>
                  <CardDescription>修改后可强制其他设备会话失效，降低账号泄露风险。</CardDescription>
                </CardHeader>
                <CardContent>
                  <form className="space-y-4" onSubmit={handleChangePassword}>
                  <div className="space-y-1.5">
                    <Label htmlFor="currentPassword">当前密码</Label>
                    <div className="relative">
                      <Input
                        id="currentPassword"
                        type={showCurrentPassword ? "text" : "password"}
                        value={currentPassword}
                        onChange={(event) => setCurrentPassword(event.target.value)}
                        autoComplete="current-password"
                        placeholder="请输入当前密码"
                        className="pr-10"
                      />
                      <button
                        type="button"
                        className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        onClick={() => setShowCurrentPassword((prev) => !prev)}
                        aria-label={showCurrentPassword ? "隐藏当前密码" : "显示当前密码"}
                        title={showCurrentPassword ? "隐藏当前密码" : "显示当前密码"}
                      >
                        {showCurrentPassword ? (
                          <IconEyeOff className="size-4" />
                        ) : (
                          <IconEye className="size-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="newPassword">新密码</Label>
                    <div className="relative">
                      <Input
                        id="newPassword"
                        type={showNewPassword ? "text" : "password"}
                        value={newPassword}
                        onChange={(event) => setNewPassword(event.target.value)}
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        placeholder={PASSWORD_COMPLEXITY_HINT}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={showNewPassword ? "隐藏新密码" : "显示新密码"}
                        title={showNewPassword ? "隐藏新密码" : "显示新密码"}
                      >
                        {showNewPassword ? (
                          <IconEyeOff className="size-4" />
                        ) : (
                          <IconEye className="size-4" />
                        )}
                      </button>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleGeneratePasswordForChange}
                      disabled={changingPassword}
                    >
                      生成随机密码
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      密码要求：{PASSWORD_COMPLEXITY_HINT}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="confirmPassword">确认新密码</Label>
                    <div className="relative">
                      <Input
                        id="confirmPassword"
                        type={showConfirmPassword ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        placeholder="再次输入新密码"
                        className="pr-10"
                      />
                      <button
                        type="button"
                        className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? "隐藏确认密码" : "显示确认密码"}
                        title={showConfirmPassword ? "隐藏确认密码" : "显示确认密码"}
                      >
                        {showConfirmPassword ? (
                          <IconEyeOff className="size-4" />
                        ) : (
                          <IconEye className="size-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <label
                    htmlFor="revokeOtherSessions"
                    className="flex items-center gap-2 text-sm text-foreground"
                  >
                    <Checkbox
                      id="revokeOtherSessions"
                      checked={revokeOtherSessions}
                      onCheckedChange={(checked) => setRevokeOtherSessions(checked === true)}
                    />
                    同步注销其他设备会话
                  </label>

                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={changingPassword}>
                      <IconKey data-icon="inline-start" />
                      {changingPassword ? "提交中..." : "确认修改密码"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setCurrentPassword("");
                        setNewPassword("");
                        setConfirmPassword("");
                        setShowCurrentPassword(false);
                        setShowNewPassword(false);
                        setShowConfirmPassword(false);
                      }}
                      disabled={changingPassword}
                    >
                      <IconRefresh data-icon="inline-start" />
                      清空输入
                    </Button>
                  </div>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>
          ) : null}
        </Tabs>
      </div>
    </div>
  );
}
