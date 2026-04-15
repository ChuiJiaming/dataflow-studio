'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  IconChartBar,
  IconEye,
  IconEyeOff,
  IconFileAnalytics,
  IconLock,
  IconMail,
  IconShieldCheck,
  IconSparkles,
  IconUserSearch,
} from '@tabler/icons-react';

import { authClient } from '@/lib/auth-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import Image from 'next/image';

const features = [
  {
    icon: IconChartBar,
    title: '规则识别',
    description: '按统一口径自动识别候选学生并生成批次结果。',
  },
  {
    icon: IconUserSearch,
    title: '智能分析',
    description: '支持学生消费总结与批次总结报告，辅助研判决策。',
  },
  {
    icon: IconFileAnalytics,
    title: '可追溯审计',
    description: '完整记录操作日志，支持全流程追踪复盘。',
  },
];

type AuthMethodsPayload = {
  emailPassword: boolean;
  ssoCas: boolean;
  ssoReady?: boolean;
};

function resolveSafeNextPath(rawNext: string | null) {
  if (!rawNext) {
    return '/dashboard/overview';
  }
  if (!rawNext.startsWith('/') || rawNext.startsWith('//')) {
    return '/dashboard/overview';
  }
  return rawNext;
}

export function LoginPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [authMethods, setAuthMethods] = useState<AuthMethodsPayload>({
    emailPassword: true,
    ssoCas: false,
    ssoReady: false,
  });
  const [loadingMethods, setLoadingMethods] = useState(true);

  useEffect(() => {
    let isCancelled = false;

    async function loadAuthMethods() {
      try {
        const response = await fetch('/api/auth/methods', {
          method: 'GET',
          cache: 'no-store',
        });
        if (!response.ok) {
          throw new Error('Failed to load auth methods');
        }
        const payload = (await response.json()) as AuthMethodsPayload;
        if (!isCancelled) {
          setAuthMethods({
            emailPassword: payload.emailPassword !== false,
            ssoCas: payload.ssoCas === true,
            ssoReady: payload.ssoReady === true,
          });
        }
      } catch {
        if (!isCancelled) {
          setAuthMethods({
            emailPassword: true,
            ssoCas: false,
            ssoReady: false,
          });
        }
      } finally {
        if (!isCancelled) {
          setLoadingMethods(false);
        }
      }
    }

    void loadAuthMethods();

    return () => {
      isCancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setPending(true);

    try {
      const { error: signInError } = await authClient.signIn.email({
        email,
        password,
        rememberMe: true,
      });

      if (signInError) {
        setError(signInError.message || '登录失败，请检查账号或密码。');
        return;
      }

      const target = resolveSafeNextPath(searchParams.get('next'));

      router.replace(target);
      router.refresh();
    } catch {
      setError('登录失败，请稍后再试。');
    } finally {
      setPending(false);
    }
  }

  async function handleSsoLogin() {
    setError('');

    if (authMethods.ssoReady === false) {
      setError('SSO 已启用，但 CAS 地址尚未配置完整，请联系管理员检查高级配置。');
      return;
    }

    setPending(true);

    try {
      const callbackURL = resolveSafeNextPath(searchParams.get('next'));
      const response = await fetch('/api/auth/sign-in/cas', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          callbackURL,
          newUserCallbackURL: callbackURL,
          errorCallbackURL: '/no-permission',
          requestSignUp: false,
          disableRedirect: false,
        }),
      });

      const payload = (await response.json()) as {
        url?: string;
        error?: {
          message?: string;
        };
      };

      if (!response.ok || typeof payload.url !== 'string') {
        throw new Error(payload.error?.message || 'SSO 登录发起失败，请联系管理员。');
      }

      window.location.href = payload.url;
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : 'SSO 登录失败，请稍后重试。');
      setPending(false);
    }
  }

  return (
    <div className="relative flex min-h-screen bg-background">
      <section className="relative hidden w-1/2 overflow-hidden border-r bg-gradient-to-br from-primary/5 via-primary/10 to-primary/5 p-10 lg:flex lg:flex-col lg:justify-between xl:p-12">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -top-24 -left-20 size-80 rounded-full bg-primary/15 blur-3xl" />
          <div className="absolute -right-24 -bottom-24 size-80 rounded-full bg-primary/10 blur-3xl" />
        </div>

        <div className="relative">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background/80 px-3 py-1.5 text-xs font-medium text-primary backdrop-blur-sm">
            <IconSparkles className="size-3.5" />
            精准资助服务系统
          </div>

          <h1 className="mt-8 text-4xl leading-tight font-bold tracking-tight text-foreground space-y-2.5">
            <span className="text-primary">精准资助服务系统</span>
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
            基于统一数据口径，提供统计任务、执行批次、AI
            分析与安全审计能力，高效协同决策支持。
          </p>
        </div>

        <div className="relative space-y-4">
          {features.map(feature => {
            const FeatureIcon = feature.icon;

            return (
              <div
                key={feature.title}
                className="flex items-start gap-4 rounded-xl border border-border/60 bg-card/80 p-4 backdrop-blur-sm transition-colors hover:bg-card"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <FeatureIcon className="size-5" />
                </div>
                <div>
                  <div className="text-sm font-medium text-foreground">
                    {feature.title}
                  </div>
                  <div className="mt-0.5 text-sm text-muted-foreground">
                    {feature.description}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="relative text-xs text-muted-foreground">
          &copy; {new Date().getFullYear()} 上海海洋大学 版权所有
        </div>
      </section>

      <section className="flex w-full items-center justify-center p-6 lg:w-1/2 lg:p-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary">
              <IconSparkles className="size-3.5" />
              精准资助服务系统
            </div>
          </div>

          <div className="mb-8 space-y-2.5">
            <Image
              src="/logo_shou.png"
              alt="Logo"
              width={200}
              height={50}
              className="mr-2"
            />
            <p className="mt-1 text-sm text-muted-foreground">
              使用管理员或授权用户账号进入系统。
            </p>
          </div>

          <form className="space-y-5" onSubmit={handleSubmit}>
            {authMethods.emailPassword ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-sm font-medium">
                    邮箱
                  </Label>
                  <div className="relative">
                    <IconMail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      className="h-10 pl-10"
                      placeholder="admin@example.com"
                      value={email}
                      onChange={event => setEmail(event.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password" className="text-sm font-medium">
                    密码
                  </Label>
                  <div className="relative">
                    <IconLock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      minLength={8}
                      className="h-10 pl-10 pr-10"
                      placeholder="请输入密码"
                      value={password}
                      onChange={event => setPassword(event.target.value)}
                    />
                    <button
                      type="button"
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                      onClick={() => setShowPassword(prev => !prev)}
                      aria-label={showPassword ? '隐藏密码' : '显示密码'}
                      title={showPassword ? '隐藏密码' : '显示密码'}
                    >
                      {showPassword ? (
                        <IconEyeOff className="size-4" />
                      ) : (
                        <IconEye className="size-4" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
                本地账号密码登录已关闭，请使用下方 SSO 单点登录。
              </div>
            )}

            {error ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {error}
              </div>
            ) : null}

            {authMethods.emailPassword ? (
              <Button className="h-10 w-full" type="submit" disabled={pending}>
                {pending ? '登录中...' : '进入系统'}
              </Button>
            ) : null}

            {authMethods.ssoCas ? (
              <Button
                type="button"
                variant="outline"
                className="h-10 w-full"
                disabled={pending || loadingMethods || authMethods.ssoReady === false}
                onClick={() => void handleSsoLogin()}
              >
                <IconShieldCheck className="size-4" />
                统一身份认证（SSO）
              </Button>
            ) : null}

            {authMethods.ssoCas && authMethods.ssoReady === false ? (
              <p className="text-center text-xs text-amber-600">
                SSO 已开启，但认证地址未配置完整，暂不可使用。
              </p>
            ) : null}

            {!authMethods.ssoCas && authMethods.ssoReady === true ? (
              <p className="text-center text-xs text-muted-foreground">
                SSO 认证地址已配置，但当前处于关闭状态，请联系管理员在高级配置中启用。
              </p>
            ) : null}

            <p className="text-center text-xs text-muted-foreground">
              登录即表示您同意我们的服务条款和隐私政策。
            </p>
          </form>
        </div>
      </section>
    </div>
  );
}
