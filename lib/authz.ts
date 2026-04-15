import { headers as nextHeaders } from "next/headers";
import { RoleCode } from "@prisma/client";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  readNestedString,
  readSsoAuthConfigPublicView,
} from "@/lib/sso-config-store";

export type Viewer = {
  userId: string;
  name: string;
  email: string;
  loginType: "LOCAL" | "SSO" | "MIXED";
  stableId: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  identityType: string | null;
  identityName: string | null;
  canChangePassword: boolean;
  roleCodes: RoleCode[];
  roleNames: string[];
  collegeScopes: string[];
};

export const DEMO_READ_ONLY_MESSAGE = "演示账号仅可查看，不允许修改。";

function readCasFieldFromRawAttributes(input: {
  rawAttributes: unknown;
  configuredPath?: string | null;
}) {
  const normalizedPath = input.configuredPath?.trim();
  if (!normalizedPath) {
    return null;
  }

  const fromConfiguredPath = readNestedString(input.rawAttributes, normalizedPath);
  if (fromConfiguredPath) {
    return fromConfiguredPath;
  }

  if (!normalizedPath.startsWith("attributes.")) {
    return readNestedString(input.rawAttributes, `attributes.${normalizedPath}`);
  }

  return readNestedString(
    input.rawAttributes,
    normalizedPath.replace(/^attributes\./, "")
  );
}

async function resolveViewer(inputHeaders: Headers): Promise<Viewer | null> {
  const session = await auth.api.getSession({
    headers: inputHeaders,
  });

  if (!session?.user?.id) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: {
      id: session.user.id,
    },
    select: {
      id: true,
      name: true,
      email: true,
      accounts: {
        select: {
          providerId: true,
          accountId: true,
        },
      },
      casProfile: {
        select: {
          stableId: true,
          departmentCode: true,
          departmentName: true,
          identityType: true,
          identityName: true,
          rawAttributes: true,
        },
      },
      userRoles: {
        include: {
          role: {
            select: {
              code: true,
              name: true,
            },
          },
        },
      },
      collegeScopes: {
        select: {
          collegeCode: true,
        },
      },
    },
  });
  if (!user) {
    return null;
  }

  const hasCredentialAccount = user.accounts.some(
    (item) => item.providerId === "credential"
  );
  const casAccount = user.accounts.find((item) => item.providerId === "cas");
  const hasCasAccount = Boolean(casAccount || user.casProfile);
  const loginType: Viewer["loginType"] = hasCasAccount
    ? hasCredentialAccount
      ? "MIXED"
      : "SSO"
    : "LOCAL";
  const stableId = user.casProfile?.stableId ?? casAccount?.accountId ?? null;
  const ssoConfig = hasCasAccount ? await readSsoAuthConfigPublicView() : null;
  const departmentCode =
    user.casProfile?.departmentCode ??
    readCasFieldFromRawAttributes({
      rawAttributes: user.casProfile?.rawAttributes,
      configuredPath: ssoConfig?.departmentCodePath,
    });
  const departmentName =
    user.casProfile?.departmentName ??
    readCasFieldFromRawAttributes({
      rawAttributes: user.casProfile?.rawAttributes,
      configuredPath: ssoConfig?.departmentNamePath,
    });
  const identityType =
    user.casProfile?.identityType ??
    readCasFieldFromRawAttributes({
      rawAttributes: user.casProfile?.rawAttributes,
      configuredPath: ssoConfig?.identityTypePath,
    });
  const identityName =
    user.casProfile?.identityName ??
    readCasFieldFromRawAttributes({
      rawAttributes: user.casProfile?.rawAttributes,
      configuredPath: ssoConfig?.identityNamePath,
    });

  return {
    userId: user.id,
    name: user.name ?? "",
    email: user.email ?? "",
    loginType,
    stableId,
    departmentCode: departmentCode ?? null,
    departmentName: departmentName ?? null,
    identityType: identityType ?? null,
    identityName: identityName ?? null,
    canChangePassword: hasCredentialAccount && !hasCasAccount,
    roleCodes: user.userRoles.map((item) => item.role.code),
    roleNames: user.userRoles.map((item) => item.role.name),
    collegeScopes: user.collegeScopes.map((item) => item.collegeCode),
  };
}

export async function getViewerFromRequest(request: Request) {
  return resolveViewer(new Headers(request.headers));
}

export async function getViewerFromServer() {
  const headersStore = await nextHeaders();
  return resolveViewer(new Headers(headersStore));
}

export function hasAnyRole(viewer: Viewer, roles: RoleCode[]) {
  return roles.some((role) => viewer.roleCodes.includes(role));
}

export function canAdminRead(viewer: Viewer) {
  return hasAnyRole(viewer, [RoleCode.ADMIN, RoleCode.FUNDING_STAFF]);
}

export function canAdminWrite(viewer: Viewer) {
  return hasAnyRole(viewer, [RoleCode.ADMIN]);
}
