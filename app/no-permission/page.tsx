import Link from "next/link";

export default function NoPermissionPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-6">
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm">
        <h1 className="text-lg font-semibold text-foreground">无权限访问</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          SSO 登录已成功，但当前账号未在系统用户管理中预授权，请联系管理员开通后重试。
        </p>
        <div className="mt-5 flex items-center gap-2">
          <Link
            href="/login"
            className="inline-flex h-8 items-center justify-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
          >
            返回登录页
          </Link>
          <Link
            href="/api/logout"
            className="inline-flex h-8 items-center justify-center rounded-lg border border-border bg-background px-2.5 text-sm font-medium text-foreground transition hover:bg-muted"
          >
            重新登录
          </Link>
        </div>
      </div>
    </div>
  );
}
