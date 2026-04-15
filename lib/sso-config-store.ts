import { Prisma } from "@prisma/client";
import { __internal as casInternal } from "better-auth-cas";

import { prisma } from "@/lib/prisma";

export const SSO_AUTH_CONFIG_SINGLETON_KEY = "default";
export const DEFAULT_CAS_CALLBACK_PATH = "/cas/callback";
export const DEFAULT_SSO_FALLBACK_EMAIL_DOMAIN = "sso.local";

const DEFAULT_PROFILE_MAPPING = casInternal.DEFAULT_CAS_PROFILE_MAPPING;

type SsoAuthConfigRecord = Prisma.SsoAuthConfigGetPayload<{
  select: {
    id: true;
    ssoEnabled: true;
    casBaseUrl: true;
    casValidateUrl: true;
    casRedirectUri: true;
    casCallbackPath: true;
    casLogoutUrl: true;
    casLogoutServiceUrl: true;
    profilePath: true;
    stableIdPaths: true;
    namePaths: true;
    emailPaths: true;
    imagePaths: true;
    fallbackEmailDomain: true;
    departmentCodePath: true;
    departmentNamePath: true;
    identityTypePath: true;
    identityNamePath: true;
    updatedAt: true;
  };
}>;

type SsoAuthConfigDelegate = {
  findUnique: (args: unknown) => Promise<SsoAuthConfigRecord | null>;
  upsert: (args: unknown) => Promise<unknown>;
};

export type SsoAuthConfigPublicView = {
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
  updatedAt: Date | null;
};

export type ResolvedSsoAuthConfig = SsoAuthConfigPublicView & {
  origin: string;
  isReady: boolean;
};

export type SaveSsoAuthConfigInput = {
  ssoEnabled?: boolean;
  casBaseUrl?: string;
  casValidateUrl?: string;
  casRedirectUri?: string;
  casCallbackPath?: string;
  casLogoutUrl?: string;
  casLogoutServiceUrl?: string;
  profilePath?: string;
  stableIdPaths?: string[];
  namePaths?: string[];
  emailPaths?: string[];
  imagePaths?: string[];
  fallbackEmailDomain?: string;
  departmentCodePath?: string;
  departmentNamePath?: string;
  identityTypePath?: string;
  identityNamePath?: string;
};

const DEFAULT_PUBLIC_VIEW: SsoAuthConfigPublicView = {
  ssoEnabled: false,
  casBaseUrl: null,
  casValidateUrl: null,
  casRedirectUri: null,
  casCallbackPath: DEFAULT_CAS_CALLBACK_PATH,
  casLogoutUrl: null,
  casLogoutServiceUrl: null,
  profilePath: null,
  stableIdPaths: [...DEFAULT_PROFILE_MAPPING.stableIdPaths],
  namePaths: [...DEFAULT_PROFILE_MAPPING.namePaths],
  emailPaths: [...DEFAULT_PROFILE_MAPPING.emailPaths],
  imagePaths: [...DEFAULT_PROFILE_MAPPING.imagePaths],
  fallbackEmailDomain: DEFAULT_SSO_FALLBACK_EMAIL_DOMAIN,
  departmentCodePath: "departmentCode",
  departmentNamePath: "departmentName",
  identityTypePath: "identityType",
  identityNamePath: "identityName",
  updatedAt: null,
};

function normalizeNullableString(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function normalizePathInput(path?: string | null) {
  const normalized = normalizeNullableString(path);
  return normalized ?? null;
}

export function normalizeFallbackEmailDomain(value?: string | null) {
  const normalized = value?.trim().toLowerCase().replace(/^@+/, "");
  if (!normalized) {
    return DEFAULT_SSO_FALLBACK_EMAIL_DOMAIN;
  }

  const sanitized = normalized.replace(/^\.+|\.+$/g, "");
  if (!sanitized) {
    return DEFAULT_SSO_FALLBACK_EMAIL_DOMAIN;
  }

  if (!/^[a-z0-9.-]+$/.test(sanitized)) {
    return DEFAULT_SSO_FALLBACK_EMAIL_DOMAIN;
  }

  return sanitized;
}

export function buildSsoFallbackEmail(
  stableId: string,
  fallbackEmailDomain?: string | null
) {
  const localPart = stableId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "_")
    .replace(/^_+|_+$/g, "");
  const normalizedLocalPart = localPart || "sso-user";
  const domain = normalizeFallbackEmailDomain(fallbackEmailDomain);
  return `${normalizedLocalPart}@${domain}`;
}

function normalizePathArray(input: unknown, fallback: readonly string[]) {
  if (!Array.isArray(input)) {
    return [...fallback];
  }

  const normalized = input
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);

  return normalized.length > 0 ? normalized : [...fallback];
}

function toPublicView(record: SsoAuthConfigRecord | null): SsoAuthConfigPublicView {
  return {
    ssoEnabled: record?.ssoEnabled ?? DEFAULT_PUBLIC_VIEW.ssoEnabled,
    casBaseUrl: normalizeNullableString(record?.casBaseUrl),
    casValidateUrl: normalizeNullableString(record?.casValidateUrl),
    casRedirectUri: normalizeNullableString(record?.casRedirectUri),
    casCallbackPath:
      normalizeNullableString(record?.casCallbackPath) ?? DEFAULT_CAS_CALLBACK_PATH,
    casLogoutUrl: normalizeNullableString(record?.casLogoutUrl),
    casLogoutServiceUrl: normalizeNullableString(record?.casLogoutServiceUrl),
    profilePath: normalizePathInput(record?.profilePath),
    stableIdPaths: normalizePathArray(
      record?.stableIdPaths,
      DEFAULT_PROFILE_MAPPING.stableIdPaths
    ),
    namePaths: normalizePathArray(record?.namePaths, DEFAULT_PROFILE_MAPPING.namePaths),
    emailPaths: normalizePathArray(record?.emailPaths, DEFAULT_PROFILE_MAPPING.emailPaths),
    imagePaths: normalizePathArray(record?.imagePaths, DEFAULT_PROFILE_MAPPING.imagePaths),
    fallbackEmailDomain: normalizeFallbackEmailDomain(record?.fallbackEmailDomain),
    departmentCodePath:
      normalizePathInput(record?.departmentCodePath) ??
      DEFAULT_PUBLIC_VIEW.departmentCodePath,
    departmentNamePath:
      normalizePathInput(record?.departmentNamePath) ??
      DEFAULT_PUBLIC_VIEW.departmentNamePath,
    identityTypePath:
      normalizePathInput(record?.identityTypePath) ?? DEFAULT_PUBLIC_VIEW.identityTypePath,
    identityNamePath:
      normalizePathInput(record?.identityNamePath) ?? DEFAULT_PUBLIC_VIEW.identityNamePath,
    updatedAt: record?.updatedAt ?? null,
  };
}

function normalizeOrigin(value?: string | null) {
  const normalized = value?.trim();
  if (normalized) {
    return normalized.replace(/\/$/, "");
  }

  const fallback = process.env.BETTER_AUTH_URL?.trim();
  if (fallback) {
    return fallback.replace(/\/$/, "");
  }

  return "http://localhost:3000";
}

function resolveCallbackPath(path?: string | null) {
  const normalized = path?.trim();
  if (!normalized) {
    return DEFAULT_CAS_CALLBACK_PATH;
  }

  if (normalized.startsWith("/")) {
    return normalized;
  }

  return `/${normalized}`;
}

function resolveRedirectUri(origin: string, callbackPath: string, configured?: string | null) {
  const normalized = configured?.trim();
  if (normalized) {
    return normalized;
  }

  return `${origin}/api/auth${resolveCallbackPath(callbackPath)}`;
}

function resolveValidateUrl(casBaseUrl: string | null, configured?: string | null) {
  const normalized = configured?.trim();
  if (normalized) {
    return normalized;
  }

  if (!casBaseUrl) {
    return null;
  }

  return `${casBaseUrl.replace(/\/$/, "")}/serviceValidate`;
}

function resolveLogoutUrl(casBaseUrl: string | null, configured?: string | null) {
  const normalized = configured?.trim();
  if (normalized) {
    return normalized;
  }

  if (!casBaseUrl) {
    return null;
  }

  return `${casBaseUrl.replace(/\/$/, "")}/logout`;
}

function isSsoConfigStorageUnavailableError(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2021" || error.code === "P2022";
  }

  if (error instanceof Error) {
    return (
      error.message.includes("ssoAuthConfig") ||
      error.message.includes("sso_auth_configs")
    );
  }

  return false;
}

function getSsoConfigDelegate() {
  return (prisma as unknown as { ssoAuthConfig?: SsoAuthConfigDelegate }).ssoAuthConfig;
}

export async function readSsoAuthConfigRecord() {
  const delegate = getSsoConfigDelegate();
  if (!delegate || typeof delegate.findUnique !== "function") {
    return null;
  }

  try {
    return await delegate.findUnique({
      where: {
        singletonKey: SSO_AUTH_CONFIG_SINGLETON_KEY,
      },
      select: {
        id: true,
        ssoEnabled: true,
        casBaseUrl: true,
        casValidateUrl: true,
        casRedirectUri: true,
        casCallbackPath: true,
        casLogoutUrl: true,
        casLogoutServiceUrl: true,
        profilePath: true,
        stableIdPaths: true,
        namePaths: true,
        emailPaths: true,
        imagePaths: true,
        fallbackEmailDomain: true,
        departmentCodePath: true,
        departmentNamePath: true,
        identityTypePath: true,
        identityNamePath: true,
        updatedAt: true,
      },
    });
  } catch (error) {
    if (isSsoConfigStorageUnavailableError(error)) {
      return null;
    }
    throw error;
  }
}

export async function readSsoAuthConfigPublicView() {
  try {
    const record = await readSsoAuthConfigRecord();
    return toPublicView(record);
  } catch {
    return {
      ...DEFAULT_PUBLIC_VIEW,
    };
  }
}

function normalizeStringArrayInput(input?: string[] | null) {
  if (!Array.isArray(input)) {
    return null;
  }

  const normalized = input
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);

  return normalized.length > 0 ? normalized : null;
}

function hasOwnField<T extends object>(input: T, key: keyof T) {
  return Object.prototype.hasOwnProperty.call(input, key);
}

export async function saveSsoAuthConfig(input: SaveSsoAuthConfigInput) {
  const updateData: Prisma.SsoAuthConfigUpdateInput = {};
  const createData: Prisma.SsoAuthConfigCreateInput = {
    singletonKey: SSO_AUTH_CONFIG_SINGLETON_KEY,
  };

  if (hasOwnField(input, "ssoEnabled") && input.ssoEnabled !== undefined) {
    updateData.ssoEnabled = input.ssoEnabled;
    createData.ssoEnabled = input.ssoEnabled;
  }

  if (hasOwnField(input, "casBaseUrl")) {
    const casBaseUrl = normalizeNullableString(input.casBaseUrl);
    updateData.casBaseUrl = casBaseUrl;
    createData.casBaseUrl = casBaseUrl;
  }

  if (hasOwnField(input, "casValidateUrl")) {
    const casValidateUrl = normalizeNullableString(input.casValidateUrl);
    updateData.casValidateUrl = casValidateUrl;
    createData.casValidateUrl = casValidateUrl;
  }

  if (hasOwnField(input, "casRedirectUri")) {
    const casRedirectUri = normalizeNullableString(input.casRedirectUri);
    updateData.casRedirectUri = casRedirectUri;
    createData.casRedirectUri = casRedirectUri;
  }

  if (hasOwnField(input, "casCallbackPath")) {
    const casCallbackPath = normalizeNullableString(input.casCallbackPath);
    const resolvedPath = casCallbackPath
      ? resolveCallbackPath(casCallbackPath)
      : DEFAULT_CAS_CALLBACK_PATH;
    updateData.casCallbackPath = resolvedPath;
    createData.casCallbackPath = resolvedPath;
  }

  if (hasOwnField(input, "casLogoutUrl")) {
    const casLogoutUrl = normalizeNullableString(input.casLogoutUrl);
    updateData.casLogoutUrl = casLogoutUrl;
    createData.casLogoutUrl = casLogoutUrl;
  }

  if (hasOwnField(input, "casLogoutServiceUrl")) {
    const casLogoutServiceUrl = normalizeNullableString(input.casLogoutServiceUrl);
    updateData.casLogoutServiceUrl = casLogoutServiceUrl;
    createData.casLogoutServiceUrl = casLogoutServiceUrl;
  }

  if (hasOwnField(input, "profilePath")) {
    const profilePath = normalizePathInput(input.profilePath);
    updateData.profilePath = profilePath;
    createData.profilePath = profilePath;
  }

  if (hasOwnField(input, "stableIdPaths")) {
    const stableIdPaths = normalizeStringArrayInput(input.stableIdPaths) ?? [];
    updateData.stableIdPaths = stableIdPaths;
    createData.stableIdPaths = stableIdPaths;
  }

  if (hasOwnField(input, "namePaths")) {
    const namePaths = normalizeStringArrayInput(input.namePaths) ?? [];
    updateData.namePaths = namePaths;
    createData.namePaths = namePaths;
  }

  if (hasOwnField(input, "emailPaths")) {
    const emailPaths = normalizeStringArrayInput(input.emailPaths) ?? [];
    updateData.emailPaths = emailPaths;
    createData.emailPaths = emailPaths;
  }

  if (hasOwnField(input, "imagePaths")) {
    const imagePaths = normalizeStringArrayInput(input.imagePaths) ?? [];
    updateData.imagePaths = imagePaths;
    createData.imagePaths = imagePaths;
  }

  if (hasOwnField(input, "fallbackEmailDomain")) {
    const fallbackEmailDomain = normalizeFallbackEmailDomain(
      input.fallbackEmailDomain
    );
    updateData.fallbackEmailDomain = fallbackEmailDomain;
    createData.fallbackEmailDomain = fallbackEmailDomain;
  }

  if (hasOwnField(input, "departmentCodePath")) {
    const departmentCodePath = normalizePathInput(input.departmentCodePath);
    updateData.departmentCodePath = departmentCodePath;
    createData.departmentCodePath = departmentCodePath;
  }

  if (hasOwnField(input, "departmentNamePath")) {
    const departmentNamePath = normalizePathInput(input.departmentNamePath);
    updateData.departmentNamePath = departmentNamePath;
    createData.departmentNamePath = departmentNamePath;
  }

  if (hasOwnField(input, "identityTypePath")) {
    const identityTypePath = normalizePathInput(input.identityTypePath);
    updateData.identityTypePath = identityTypePath;
    createData.identityTypePath = identityTypePath;
  }

  if (hasOwnField(input, "identityNamePath")) {
    const identityNamePath = normalizePathInput(input.identityNamePath);
    updateData.identityNamePath = identityNamePath;
    createData.identityNamePath = identityNamePath;
  }

  if (Object.keys(updateData).length === 0) {
    throw new Error("未检测到可保存的配置项。");
  }

  const delegate = getSsoConfigDelegate();
  if (!delegate || typeof delegate.upsert !== "function") {
    throw new Error("SSO 配置存储尚未就绪，请先执行 Prisma Generate 并重启服务。");
  }

  try {
    await delegate.upsert({
      where: {
        singletonKey: SSO_AUTH_CONFIG_SINGLETON_KEY,
      },
      create: createData,
      update: updateData,
    });
  } catch (error) {
    if (isSsoConfigStorageUnavailableError(error)) {
      throw new Error("SSO 配置存储尚未就绪，请先完成数据库迁移后重试。");
    }
    throw error;
  }

  return readSsoAuthConfigPublicView();
}

export async function resolveSsoAuthConfigForRequest(options?: { origin?: string | null }) {
  const view = await readSsoAuthConfigPublicView();
  const origin = normalizeOrigin(options?.origin);
  const callbackPath = resolveCallbackPath(view.casCallbackPath);

  const casBaseUrl = normalizeNullableString(view.casBaseUrl);
  const casRedirectUri = resolveRedirectUri(origin, callbackPath, view.casRedirectUri);
  const casValidateUrl = resolveValidateUrl(casBaseUrl, view.casValidateUrl);
  const casLogoutUrl = resolveLogoutUrl(casBaseUrl, view.casLogoutUrl);
  const casLogoutServiceUrl =
    normalizeNullableString(view.casLogoutServiceUrl) || `${origin}/login`;
  const fallbackEmailDomain = normalizeFallbackEmailDomain(view.fallbackEmailDomain);

  return {
    ...view,
    origin,
    casBaseUrl,
    casCallbackPath: callbackPath,
    casRedirectUri,
    casValidateUrl,
    casLogoutUrl,
    casLogoutServiceUrl,
    fallbackEmailDomain,
    isReady: Boolean(casBaseUrl && casValidateUrl && casRedirectUri),
  } satisfies ResolvedSsoAuthConfig;
}

export function readNestedString(input: unknown, path?: string | null) {
  const normalizedPath = path?.trim();
  if (!normalizedPath) {
    return null;
  }

  const value = normalizedPath
    .split(".")
    .reduce<unknown>((current, key) => {
      if (!current || typeof current !== "object") {
        return undefined;
      }
      return (current as Record<string, unknown>)[key];
    }, input);

  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();
  return normalized ? normalized : null;
}

export function normalizeProfileSource(rawProfile: unknown, profilePath?: string | null) {
  const normalizedPath = profilePath?.trim();
  if (!normalizedPath) {
    return rawProfile;
  }

  return normalizedPath
    .split(".")
    .reduce<unknown>((current, key) => {
      if (!current || typeof current !== "object") {
        return undefined;
      }
      return (current as Record<string, unknown>)[key];
    }, rawProfile);
}
