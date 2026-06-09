import { NextResponse } from "next/server";

import { resolveSsoAuthConfigForRequest } from "@/lib/sso-config-store";
import { normalizeCasBaseUrl, resolveCasServiceUrl } from "@/lib/sso-cas-runtime";
import { resolveRequestOrigin } from "@/lib/request-origin";

export async function GET(request: Request) {
  const requestOrigin = resolveRequestOrigin(
    request,
    process.env.BETTER_AUTH_URL?.trim() || "http://localhost:3000"
  );
  const runtimeConfig = await resolveSsoAuthConfigForRequest({
    origin: requestOrigin,
  });

  if (!runtimeConfig.ssoEnabled || !runtimeConfig.isReady || !runtimeConfig.casBaseUrl) {
    return NextResponse.redirect(new URL("/no-permission", request.url), 302);
  }

  const rawService = new URL(request.url).searchParams.get("service");
  const serviceUrl = resolveCasServiceUrl(rawService, runtimeConfig.casRedirectUri);

  const casLoginUrl = new URL(`${normalizeCasBaseUrl(runtimeConfig.casBaseUrl)}/login`);
  casLoginUrl.searchParams.set("service", serviceUrl);

  return NextResponse.redirect(casLoginUrl, 302);
}
