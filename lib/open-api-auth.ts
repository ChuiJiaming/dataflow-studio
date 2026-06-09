import crypto from "node:crypto";
import { RoleCode } from "@prisma/client";

import { type Viewer } from "@/lib/authz";
import { prisma } from "@/lib/prisma";

export const OPEN_API_SCOPES = [
  "runs.read",
  "data.read",
  "download.read",
  "chat",
] as const;

export type OpenApiScope = (typeof OPEN_API_SCOPES)[number];

const OPEN_API_SCOPE_SET = new Set<OpenApiScope>(OPEN_API_SCOPES);

export type ApiTokenViewer = Viewer & {
  authMode: "PAT";
  tokenId: string;
  tokenLabel: string;
  scopes: OpenApiScope[];
};

export type ApiTokenAuthResult =
  | {
      ok: true;
      viewer: ApiTokenViewer;
    }
  | {
      ok: false;
      status: 401 | 403;
      message: string;
    };

function parseScopes(value: unknown): OpenApiScope[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const scopes = value
    .map((item) => (typeof item === "string" ? item : ""))
    .filter((item): item is OpenApiScope => OPEN_API_SCOPE_SET.has(item as OpenApiScope));

  return Array.from(new Set(scopes));
}

function parseBearerToken(request: Request) {
  const authHeader = request.headers.get("authorization")?.trim() || "";
  if (!authHeader) {
    return null;
  }

  const [scheme, token] = authHeader.split(/\s+/, 2);
  if (!scheme || !token) {
    return null;
  }

  if (scheme.toLowerCase() !== "bearer") {
    return null;
  }

  const normalizedToken = token.trim();
  if (!normalizedToken || !normalizedToken.startsWith("pat_")) {
    return null;
  }

  return normalizedToken;
}

function getIpAddress(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0]?.trim() || null;
  }

  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim() || null;
  }

  return null;
}

function getUserAgent(request: Request) {
  const userAgent = request.headers.get("user-agent");
  return userAgent?.trim() || null;
}

export function hashApiToken(rawToken: string) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function createPatToken() {
  const random = crypto.randomBytes(32).toString("base64url");
  const token = `pat_${random}`;
  const tokenHash = hashApiToken(token);
  const tokenPrefix = token.slice(0, 16);

  return {
    token,
    tokenHash,
    tokenPrefix,
  };
}

export async function getApiViewerFromToken(
  request: Request,
  requiredScope?: OpenApiScope
): Promise<ApiTokenAuthResult> {
  const token = parseBearerToken(request);
  if (!token) {
    return {
      ok: false,
      status: 401,
      message: "Unauthorized.",
    };
  }

  const tokenHash = hashApiToken(token);
  const tokenRecord = await prisma.apiAccessToken.findUnique({
    where: {
      tokenHash,
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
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
      },
    },
  });

  if (!tokenRecord || tokenRecord.revokedAt) {
    return {
      ok: false,
      status: 401,
      message: "Unauthorized.",
    };
  }

  const scopes = parseScopes(tokenRecord.scopes);
  if (requiredScope && !scopes.includes(requiredScope)) {
    return {
      ok: false,
      status: 403,
      message: "Forbidden.",
    };
  }

  try {
    await prisma.apiAccessToken.update({
      where: {
        id: tokenRecord.id,
      },
      data: {
        lastUsedAt: new Date(),
        lastUsedIp: getIpAddress(request)?.slice(0, 64) || null,
        lastUsedUserAgent: getUserAgent(request)?.slice(0, 255) || null,
      },
    });
  } catch (error) {
    // Access log update should not block business request.
    console.error("[open-api] Failed to update token last used metadata", {
      tokenId: tokenRecord.id.toString(),
      error,
    });
  }

  return {
    ok: true,
    viewer: {
      authMode: "PAT",
      tokenId: tokenRecord.id.toString(),
      tokenLabel: tokenRecord.label,
      scopes,
      userId: tokenRecord.user.id,
      name: tokenRecord.user.name,
      email: tokenRecord.user.email,
      loginType: "LOCAL",
      stableId: null,
      departmentCode: null,
      departmentName: null,
      identityType: null,
      identityName: null,
      canChangePassword: false,
      roleCodes: tokenRecord.user.userRoles.map((item) => item.role.code as RoleCode),
      roleNames: tokenRecord.user.userRoles.map((item) => item.role.name),
      collegeScopes: tokenRecord.user.collegeScopes.map((item) => item.collegeCode),
    },
  };
}
