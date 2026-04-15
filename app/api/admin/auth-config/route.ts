import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  canAdminRead,
  canAdminWrite,
  DEMO_READ_ONLY_MESSAGE,
  getViewerFromRequest,
} from "@/lib/authz";
import {
  readSsoAuthConfigPublicView,
  saveSsoAuthConfig,
} from "@/lib/sso-config-store";
import { fail, ok } from "@/lib/stat/http";

const updateAuthConfigSchema = z.object({
  ssoEnabled: z.boolean().optional(),
  casBaseUrl: z.string().trim().max(512).optional(),
  casValidateUrl: z.string().trim().max(512).optional(),
  casRedirectUri: z.string().trim().max(512).optional(),
  casCallbackPath: z.string().trim().max(255).optional(),
  casLogoutUrl: z.string().trim().max(512).optional(),
  casLogoutServiceUrl: z.string().trim().max(512).optional(),
  profilePath: z.string().trim().max(255).optional(),
  stableIdPaths: z.array(z.string().trim().min(1).max(255)).max(10).optional(),
  namePaths: z.array(z.string().trim().min(1).max(255)).max(10).optional(),
  emailPaths: z.array(z.string().trim().min(1).max(255)).max(10).optional(),
  imagePaths: z.array(z.string().trim().min(1).max(255)).max(10).optional(),
  fallbackEmailDomain: z.string().trim().max(255).optional(),
  departmentCodePath: z.string().trim().max(255).optional(),
  departmentNamePath: z.string().trim().max(255).optional(),
  identityTypePath: z.string().trim().max(255).optional(),
  identityNamePath: z.string().trim().max(255).optional(),
});

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }

    const payload = await readSsoAuthConfigPublicView();

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_auth_config",
      request,
    });

    return ok(payload);
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : "Failed to load auth config.",
      500
    );
  }
}

export async function PUT(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }
    if (!canAdminWrite(viewer)) {
      return fail(DEMO_READ_ONLY_MESSAGE, 403);
    }

    const payload = updateAuthConfigSchema.parse(await request.json());

    const savePayload: Parameters<typeof saveSsoAuthConfig>[0] = {};

    if ("ssoEnabled" in payload) {
      savePayload.ssoEnabled = payload.ssoEnabled;
    }
    if ("casBaseUrl" in payload) {
      savePayload.casBaseUrl = payload.casBaseUrl;
    }
    if ("casValidateUrl" in payload) {
      savePayload.casValidateUrl = payload.casValidateUrl;
    }
    if ("casRedirectUri" in payload) {
      savePayload.casRedirectUri = payload.casRedirectUri;
    }
    if ("casCallbackPath" in payload) {
      savePayload.casCallbackPath = payload.casCallbackPath;
    }
    if ("casLogoutUrl" in payload) {
      savePayload.casLogoutUrl = payload.casLogoutUrl;
    }
    if ("casLogoutServiceUrl" in payload) {
      savePayload.casLogoutServiceUrl = payload.casLogoutServiceUrl;
    }
    if ("profilePath" in payload) {
      savePayload.profilePath = payload.profilePath;
    }
    if ("stableIdPaths" in payload) {
      savePayload.stableIdPaths = payload.stableIdPaths;
    }
    if ("namePaths" in payload) {
      savePayload.namePaths = payload.namePaths;
    }
    if ("emailPaths" in payload) {
      savePayload.emailPaths = payload.emailPaths;
    }
    if ("imagePaths" in payload) {
      savePayload.imagePaths = payload.imagePaths;
    }
    if ("fallbackEmailDomain" in payload) {
      savePayload.fallbackEmailDomain = payload.fallbackEmailDomain;
    }
    if ("departmentCodePath" in payload) {
      savePayload.departmentCodePath = payload.departmentCodePath;
    }
    if ("departmentNamePath" in payload) {
      savePayload.departmentNamePath = payload.departmentNamePath;
    }
    if ("identityTypePath" in payload) {
      savePayload.identityTypePath = payload.identityTypePath;
    }
    if ("identityNamePath" in payload) {
      savePayload.identityNamePath = payload.identityNamePath;
    }

    if (Object.keys(savePayload).length === 0) {
      return fail("未检测到可保存的配置项。", 400);
    }

    await saveSsoAuthConfig(savePayload);
    const savedPayload = await readSsoAuthConfigPublicView();

    await writeAuditLog({
      userId: viewer.userId,
      action: "UPDATE",
      resourceType: "admin_auth_config_update",
      requestPayload: {
        hasSsoEnabledUpdate: payload.ssoEnabled !== undefined,
        hasCasBaseUrlUpdate: payload.casBaseUrl !== undefined,
        hasCasValidateUrlUpdate: payload.casValidateUrl !== undefined,
        hasCasRedirectUriUpdate: payload.casRedirectUri !== undefined,
        hasCasCallbackPathUpdate: payload.casCallbackPath !== undefined,
        hasCasLogoutUrlUpdate: payload.casLogoutUrl !== undefined,
        hasCasLogoutServiceUrlUpdate: payload.casLogoutServiceUrl !== undefined,
        hasProfilePathUpdate: payload.profilePath !== undefined,
        hasStableIdPathsUpdate: payload.stableIdPaths !== undefined,
        hasNamePathsUpdate: payload.namePaths !== undefined,
        hasEmailPathsUpdate: payload.emailPaths !== undefined,
        hasImagePathsUpdate: payload.imagePaths !== undefined,
        hasFallbackEmailDomainUpdate: payload.fallbackEmailDomain !== undefined,
        hasDepartmentCodePathUpdate: payload.departmentCodePath !== undefined,
        hasDepartmentNamePathUpdate: payload.departmentNamePath !== undefined,
        hasIdentityTypePathUpdate: payload.identityTypePath !== undefined,
        hasIdentityNamePathUpdate: payload.identityNamePath !== undefined,
      },
      request,
    });

    return ok(savedPayload);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid auth config payload.", 400, error.flatten());
    }

    return fail(
      error instanceof Error ? error.message : "Failed to save auth config.",
      500
    );
  }
}
