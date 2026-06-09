import { prismaAdapter } from "better-auth/adapters/prisma";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { createStandardCasPlugin } from "better-auth-cas";
import { Prisma } from "@prisma/client";

import { prisma } from "./prisma";
import { writeAuditLog } from "./audit";
import {
  DEFAULT_SSO_FALLBACK_EMAIL_DOMAIN,
  buildSsoFallbackEmail,
  normalizeProfileSource,
  readNestedString,
  resolveSsoAuthConfigForRequest,
} from "./sso-config-store";
import { resolveRequestOrigin } from "./request-origin";

function maskEmailAddress(input: string) {
  const normalized = input.trim().toLowerCase();
  const [localPart, domain] = normalized.split("@");

  if (!localPart || !domain) {
    return null;
  }

  return `${localPart.slice(0, 1)}***@${domain}`;
}

function extractUserIdFromAuthResult(result: unknown) {
  if (typeof result !== "object" || !result) {
    return null;
  }

  const maybeUser = (result as { user?: unknown }).user;
  if (typeof maybeUser !== "object" || !maybeUser) {
    return null;
  }

  const userId = (maybeUser as { id?: unknown }).id;
  return typeof userId === "string" ? userId : null;
}

function resolveAuthBaseOrigin() {
  const source =
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_BETTER_AUTH_URL?.trim() ||
    "http://localhost:3000";

  const withoutAuthPath = source.endsWith("/api/auth")
    ? source.slice(0, -"/api/auth".length)
    : source;

  return withoutAuthPath.replace(/\/$/, "");
}

function sanitizeRelativePath(input: unknown, fallbackPath: string) {
  if (typeof input !== "string") {
    return fallbackPath;
  }

  const normalized = input.trim();
  if (!normalized.startsWith("/") || normalized.startsWith("//")) {
    return fallbackPath;
  }

  return normalized;
}

function toAbsoluteUrl(origin: string, path: string) {
  return new URL(path, origin).toString();
}

function readCookieValue(cookieHeader: string | null | undefined, name: string) {
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const [rawKey, ...rawValueParts] = pair.trim().split("=");
    if (rawKey !== name) {
      continue;
    }
    const rawValue = rawValueParts.join("=");
    if (!rawValue) {
      return null;
    }
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}

function extractSessionToken(cookieValue: string | null) {
  if (!cookieValue) {
    return null;
  }
  const token = cookieValue.split(".", 1)[0]?.trim();
  return token || null;
}

async function resolveSessionUserIdFromRequest(request?: Request) {
  if (!request) {
    return null;
  }

  const cookieHeader = request.headers.get("cookie");
  const cookieValue = readCookieValue(cookieHeader, "better-auth.session_token");
  const sessionToken = extractSessionToken(cookieValue);
  if (!sessionToken) {
    return null;
  }

  const session = await prisma.session.findUnique({
    where: {
      token: sessionToken,
    },
    select: {
      userId: true,
    },
  });

  return session?.userId ?? null;
}

function resolveProfileMappedValue(input: {
  profileSource: unknown;
  rawProfile: unknown;
  configuredPath?: string | null;
}) {
  const normalizedPath = input.configuredPath?.trim();
  if (!normalizedPath) {
    return null;
  }

  const fromSource = readNestedString(input.profileSource, normalizedPath);
  if (fromSource) {
    return fromSource;
  }

  const fromRaw = readNestedString(input.rawProfile, normalizedPath);
  if (fromRaw) {
    return fromRaw;
  }

  if (!normalizedPath.startsWith("attributes.")) {
    return readNestedString(input.rawProfile, `attributes.${normalizedPath}`);
  }

  return readNestedString(
    input.rawProfile,
    normalizedPath.replace(/^attributes\./, "")
  );
}

const AUTH_BASE_ORIGIN = resolveAuthBaseOrigin();
const CAS_PROXY_BASE_URL = `${AUTH_BASE_ORIGIN}/api/cas-proxy`;
const CAS_CALLBACK_REDIRECT_URI = `${AUTH_BASE_ORIGIN}/api/auth/cas/callback`;
const CAS_PROVIDER_ID = "cas";

const authBeforeHooks = createAuthMiddleware(async (ctx) => {
  const method = (ctx.method || "").toUpperCase();

  if (ctx.path === "/update-user" && method === "POST") {
    const userId = await resolveSessionUserIdFromRequest(ctx.request);
    if (!userId) {
      return;
    }

    const casAccount = await prisma.account.findFirst({
      where: {
        userId,
        providerId: CAS_PROVIDER_ID,
      },
      select: {
        id: true,
      },
    });

    if (casAccount) {
      throw APIError.from("FORBIDDEN", {
        message: "SSO 用户不允许修改个人姓名。",
        code: "SSO_PROFILE_READONLY",
      });
    }

    return;
  }

  if (ctx.path === "/sign-in/cas" && method === "POST") {
    const requestOrigin = resolveRequestOrigin(ctx.request, AUTH_BASE_ORIGIN);

    const runtimeConfig = await resolveSsoAuthConfigForRequest({
      origin: requestOrigin,
    });

    if (!runtimeConfig.ssoEnabled || !runtimeConfig.isReady) {
      throw APIError.from("BAD_REQUEST", {
        message: "SSO 未启用或配置不完整。",
        code: "SSO_DISABLED",
      });
    }

    const fallbackCallbackPath = "/dashboard/overview";
    const fallbackErrorPath = "/no-permission";

    const body =
      typeof ctx.body === "object" && ctx.body
        ? (ctx.body as Record<string, unknown>)
        : {};

    const callbackURL = sanitizeRelativePath(body.callbackURL, fallbackCallbackPath);
    body.callbackURL = toAbsoluteUrl(requestOrigin, callbackURL);
    body.newUserCallbackURL = toAbsoluteUrl(requestOrigin, callbackURL);
    body.errorCallbackURL = toAbsoluteUrl(requestOrigin, fallbackErrorPath);
    body.requestSignUp = false;

    ctx.body = body;
  }
});

const auditAuthHooks = createAuthMiddleware(async (ctx) => {
  const method = (ctx.method || "").toUpperCase();

  if (ctx.path !== "/sign-in/email" || method !== "POST") {
    return;
  }

  const returned = ctx.context.returned;
  const emailRaw =
    typeof ctx.body === "object" && ctx.body && "email" in ctx.body
      ? (ctx.body as { email?: unknown }).email
      : undefined;
  const maskedEmail =
    typeof emailRaw === "string" && emailRaw.trim()
      ? maskEmailAddress(emailRaw)
      : null;

  if (isAPIError(returned)) {
    await writeAuditLog({
      action: "LOGIN",
      resourceType: "auth_sign_in_failed",
      resourceId: maskedEmail,
      requestPayload: {
        status: "FAILED",
        code:
          typeof returned.body?.code === "string" ? returned.body.code : null,
        message:
          typeof returned.body?.message === "string"
            ? returned.body.message
            : null,
      },
      request: ctx.request,
    });
    return;
  }

  const userId =
    extractUserIdFromAuthResult(returned) ??
    (typeof ctx.context.newSession?.user?.id === "string"
      ? ctx.context.newSession.user.id
      : null);

  await writeAuditLog({
    userId,
    action: "LOGIN",
    resourceType: "auth_sign_in_success",
    resourceId: userId || maskedEmail,
    requestPayload: {
      status: "SUCCESS",
      method: "email_password",
    },
    request: ctx.request,
  });
});

const casPlugin = createStandardCasPlugin({
  casBaseUrl: CAS_PROXY_BASE_URL,
  validateUrl: `${CAS_PROXY_BASE_URL}/serviceValidate`,
  redirectUri: CAS_CALLBACK_REDIRECT_URI,
  callbackPath: "/cas/callback",
  providerId: CAS_PROVIDER_ID,
  fallbackName: "SSO 用户",
  fallbackEmailDomain: DEFAULT_SSO_FALLBACK_EMAIL_DOMAIN,
  onProfileResolved: async (_ctx, payload) => {
    try {
      const account = await prisma.account.findFirst({
        where: {
          providerId: payload.providerId,
          accountId: payload.accountId,
        },
        select: {
          userId: true,
        },
      });

      if (!account?.userId) {
        return;
      }

      const runtimeConfig = await resolveSsoAuthConfigForRequest();
      if (!payload.mappingResolution.email.selectedValue) {
        payload.normalizedProfile.email = buildSsoFallbackEmail(
          payload.accountId,
          runtimeConfig.fallbackEmailDomain
        );
      }
      const profileSource = normalizeProfileSource(
        payload.rawProfile,
        runtimeConfig.profilePath
      );
      const departmentCode = resolveProfileMappedValue({
        profileSource,
        rawProfile: payload.rawProfile,
        configuredPath: runtimeConfig.departmentCodePath,
      });
      const departmentName = resolveProfileMappedValue({
        profileSource,
        rawProfile: payload.rawProfile,
        configuredPath: runtimeConfig.departmentNamePath,
      });
      const identityType = resolveProfileMappedValue({
        profileSource,
        rawProfile: payload.rawProfile,
        configuredPath: runtimeConfig.identityTypePath,
      });
      const identityName = resolveProfileMappedValue({
        profileSource,
        rawProfile: payload.rawProfile,
        configuredPath: runtimeConfig.identityNamePath,
      });

      await prisma.casUserProfile.upsert({
        where: {
          userId: account.userId,
        },
        create: {
          userId: account.userId,
          stableId: payload.accountId,
          departmentCode,
          departmentName,
          identityType,
          identityName,
          rawAttributes:
            (payload.rawProfile as Prisma.InputJsonValue | null) ??
            Prisma.JsonNull,
          lastLoginAt: new Date(),
        },
        update: {
          stableId: payload.accountId,
          departmentCode,
          departmentName,
          identityType,
          identityName,
          rawAttributes:
            (payload.rawProfile as Prisma.InputJsonValue | null) ??
            Prisma.JsonNull,
          lastLoginAt: new Date(),
        },
      });
    } catch (error) {
      console.error("CAS profile persistence failed:", error);
    }
  },
});

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  onAPIError: {
    errorURL: `${AUTH_BASE_ORIGIN}/login`,
  },
  emailAndPassword: {
    enabled: true,
  },
  plugins: [casPlugin],
  hooks: {
    before: authBeforeHooks,
    after: auditAuthHooks,
  },
});
