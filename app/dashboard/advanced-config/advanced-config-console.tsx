"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { IconFilter, IconRefresh } from "@tabler/icons-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useDashboardViewer } from "@/components/dashboard-viewer-provider";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type AuthConfigPayload = {
  ssoEnabled: boolean;
  casBaseUrl: string | null;
  casValidateUrl: string | null;
  casRedirectUri: string | null;
  casCallbackPath: string;
  casLogoutUrl: string | null;
  casLogoutServiceUrl: string | null;
  profilePath: string | null;
  stableIdPaths: string[];
  namePaths: string[];
  emailPaths: string[];
  imagePaths: string[];
  fallbackEmailDomain: string;
  departmentCodePath: string | null;
  departmentNamePath: string | null;
  identityTypePath: string | null;
  identityNamePath: string | null;
  updatedAt: string | null;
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

function pathsToText(paths: string[]) {
  return paths.join("\n");
}

function textToPaths(text: string) {
  const normalized = text
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);

  return Array.from(new Set(normalized));
}

export function AdvancedConfigConsole() {
  const viewer = useDashboardViewer();
  const isReadOnlyDemoUser =
    viewer.roleCodes.includes("FUNDING_STAFF") && !viewer.roleCodes.includes("ADMIN");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [ssoEnabled, setSsoEnabled] = useState(false);
  const [casBaseUrl, setCasBaseUrl] = useState("");
  const [casValidateUrl, setCasValidateUrl] = useState("");
  const [casRedirectUri, setCasRedirectUri] = useState("");
  const [casCallbackPath, setCasCallbackPath] = useState("/cas/callback");
  const [casLogoutUrl, setCasLogoutUrl] = useState("");
  const [casLogoutServiceUrl, setCasLogoutServiceUrl] = useState("");

  const [profilePath, setProfilePath] = useState("");
  const [stableIdPaths, setStableIdPaths] = useState("id\nattributes.accountId\nattributes.userId\nuser");
  const [namePaths, setNamePaths] = useState("attributes.userName\nattributes.name\nname");
  const [emailPaths, setEmailPaths] = useState("attributes.email\nemail");
  const [imagePaths, setImagePaths] = useState("attributes.avatar\navatar\nimage");
  const [fallbackEmailDomain, setFallbackEmailDomain] = useState("sso.local");
  const [departmentCodePath, setDepartmentCodePath] = useState("departmentCode");
  const [departmentNamePath, setDepartmentNamePath] = useState("departmentName");
  const [identityTypePath, setIdentityTypePath] = useState("identityType");
  const [identityNamePath, setIdentityNamePath] = useState("identityName");

  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const configBadges = useMemo(() => {
    const ready = Boolean(casBaseUrl.trim());

    return [
      {
        key: "sso",
        label: ssoEnabled ? "SSO 已启用" : "SSO 已关闭",
        className: ssoEnabled
          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
          : "border-muted-foreground/30 bg-muted/40 text-muted-foreground",
      },
      {
        key: "ready",
        label: ready ? "CAS 地址已配置" : "CAS 地址未完整配置",
        className: ready
          ? "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300"
          : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
      },
    ];
  }, [casBaseUrl, ssoEnabled]);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await requestJson<AuthConfigPayload>("/api/admin/auth-config");
      setSsoEnabled(payload.ssoEnabled === true);
      setCasBaseUrl(payload.casBaseUrl || "");
      setCasValidateUrl(payload.casValidateUrl || "");
      setCasRedirectUri(payload.casRedirectUri || "");
      setCasCallbackPath(payload.casCallbackPath || "/cas/callback");
      setCasLogoutUrl(payload.casLogoutUrl || "");
      setCasLogoutServiceUrl(payload.casLogoutServiceUrl || "");

      setProfilePath(payload.profilePath || "");
      setStableIdPaths(pathsToText(payload.stableIdPaths || []));
      setNamePaths(pathsToText(payload.namePaths || []));
      setEmailPaths(pathsToText(payload.emailPaths || []));
      setImagePaths(pathsToText(payload.imagePaths || []));
      setFallbackEmailDomain(payload.fallbackEmailDomain || "sso.local");
      setDepartmentCodePath(payload.departmentCodePath || "");
      setDepartmentNamePath(payload.departmentNamePath || "");
      setIdentityTypePath(payload.identityTypePath || "");
      setIdentityNamePath(payload.identityNamePath || "");
      setUpdatedAt(payload.updatedAt || null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载高级配置失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isReadOnlyDemoUser) {
      toast.error("演示用户不能操作");
      return;
    }

    setSaving(true);
    try {
      const payload = await requestJson<AuthConfigPayload>("/api/admin/auth-config", {
        method: "PUT",
        body: JSON.stringify({
          ssoEnabled,
          casBaseUrl,
          casValidateUrl,
          casRedirectUri,
          casCallbackPath,
          casLogoutUrl,
          casLogoutServiceUrl,
          profilePath,
          stableIdPaths: textToPaths(stableIdPaths),
          namePaths: textToPaths(namePaths),
          emailPaths: textToPaths(emailPaths),
          imagePaths: textToPaths(imagePaths),
          fallbackEmailDomain,
          departmentCodePath,
          departmentNamePath,
          identityTypePath,
          identityNamePath,
        }),
      });

      setUpdatedAt(payload.updatedAt || null);
      toast.success("高级配置已保存，下一次 SSO 流程即时生效");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存高级配置失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconFilter className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">高级配置</span>
                {configBadges.map((item) => (
                  <Badge key={item.key} variant="outline" className={item.className}>
                    {item.label}
                  </Badge>
                ))}
              </div>
              <Button type="button" variant="outline" onClick={() => void loadConfig()} disabled={loading}>
                <IconRefresh data-icon="inline-start" />
                刷新配置
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              维护 SSO 开关、CAS 地址和属性映射路径。保存后会影响下一次 SSO 登录流程。
            </p>
          </div>

          <form className="space-y-4 p-4 sm:p-5" onSubmit={handleSave}>
            <div className="rounded-md border p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <Label htmlFor="ssoEnabled">启用 SSO 单点登录</Label>
                  <p className="text-xs text-muted-foreground">
                    关闭后登录页不显示 SSO 按钮，且 /sign-in/cas 请求会被拒绝。
                  </p>
                </div>
                <Switch
                  id="ssoEnabled"
                  checked={ssoEnabled}
                  onCheckedChange={(checked) => {
                    if (isReadOnlyDemoUser) {
                      toast.error("演示用户不能操作");
                      return;
                    }
                    setSsoEnabled(checked);
                  }}
                  disabled={saving || loading}
                />
              </div>
            </div>

            {ssoEnabled ? (
              <>
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="casBaseUrl">CAS 基础地址</Label>
                    <Input
                      id="casBaseUrl"
                      value={casBaseUrl}
                      onChange={(event) => setCasBaseUrl(event.target.value)}
                      placeholder="https://cas.example.com/cas"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="casValidateUrl">CAS 校验地址</Label>
                    <Input
                      id="casValidateUrl"
                      value={casValidateUrl}
                      onChange={(event) => setCasValidateUrl(event.target.value)}
                      placeholder="https://cas.example.com/cas/serviceValidate"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="casRedirectUri">CAS 回调完整地址</Label>
                    <Input
                      id="casRedirectUri"
                      value={casRedirectUri}
                      onChange={(event) => setCasRedirectUri(event.target.value)}
                      placeholder="https://app.example.com/api/auth/cas/callback"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="casCallbackPath">CAS 回调路径</Label>
                    <Input
                      id="casCallbackPath"
                      value={casCallbackPath}
                      onChange={(event) => setCasCallbackPath(event.target.value)}
                      placeholder="/cas/callback"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="casLogoutUrl">CAS 登出地址</Label>
                    <Input
                      id="casLogoutUrl"
                      value={casLogoutUrl}
                      onChange={(event) => setCasLogoutUrl(event.target.value)}
                      placeholder="https://cas.example.com/cas/logout"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="casLogoutServiceUrl">CAS 登出回跳地址</Label>
                    <Input
                      id="casLogoutServiceUrl"
                      value={casLogoutServiceUrl}
                      onChange={(event) => setCasLogoutServiceUrl(event.target.value)}
                      placeholder="https://app.example.com/login"
                      className="h-9"
                    />
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-1.5 lg:col-span-2">
                    <Label htmlFor="profilePath">Profile 根路径（可选）</Label>
                    <Input
                      id="profilePath"
                      value={profilePath}
                      onChange={(event) => setProfilePath(event.target.value)}
                      placeholder="attributes"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="stableIdPaths">StableId 映射路径（每行一项）</Label>
                    <Textarea
                      id="stableIdPaths"
                      value={stableIdPaths}
                      onChange={(event) => setStableIdPaths(event.target.value)}
                      rows={4}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="namePaths">姓名映射路径（每行一项）</Label>
                    <Textarea
                      id="namePaths"
                      value={namePaths}
                      onChange={(event) => setNamePaths(event.target.value)}
                      rows={4}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="emailPaths">邮箱映射路径（每行一项）</Label>
                    <Textarea
                      id="emailPaths"
                      value={emailPaths}
                      onChange={(event) => setEmailPaths(event.target.value)}
                      rows={4}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="imagePaths">头像映射路径（每行一项）</Label>
                    <Textarea
                      id="imagePaths"
                      value={imagePaths}
                      onChange={(event) => setImagePaths(event.target.value)}
                      rows={4}
                    />
                  </div>
                  <div className="space-y-1.5 lg:col-span-2">
                    <Label htmlFor="fallbackEmailDomain">邮箱缺失时 fallback 域名</Label>
                    <Input
                      id="fallbackEmailDomain"
                      value={fallbackEmailDomain}
                      onChange={(event) => setFallbackEmailDomain(event.target.value)}
                      placeholder="sso.local"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="departmentCodePath">部门编码路径</Label>
                    <Input
                      id="departmentCodePath"
                      value={departmentCodePath}
                      onChange={(event) => setDepartmentCodePath(event.target.value)}
                      placeholder="departmentCode"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="departmentNamePath">部门名称路径</Label>
                    <Input
                      id="departmentNamePath"
                      value={departmentNamePath}
                      onChange={(event) => setDepartmentNamePath(event.target.value)}
                      placeholder="departmentName"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5 lg:col-span-2">
                    <Label htmlFor="identityTypePath">身份类型路径</Label>
                    <Input
                      id="identityTypePath"
                      value={identityTypePath}
                      onChange={(event) => setIdentityTypePath(event.target.value)}
                      placeholder="identityType"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5 lg:col-span-2">
                    <Label htmlFor="identityNamePath">身份名称路径</Label>
                    <Input
                      id="identityNamePath"
                      value={identityNamePath}
                      onChange={(event) => setIdentityNamePath(event.target.value)}
                      placeholder="identityName"
                      className="h-9"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-md border border-dashed bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                SSO 已关闭，路径与地址配置已隐藏。
              </div>
            )}

            <div className="flex items-center justify-between border-t pt-3">
              <p className="text-xs text-muted-foreground">
                最近更新时间：{formatDateTimeInAppTimezone(updatedAt)}
              </p>
              <Button type="submit" disabled={saving || loading}>
                {saving ? "保存中..." : "保存高级配置"}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
