import { NextResponse } from "next/server";

import { resolveSsoAuthConfigForRequest } from "@/lib/sso-config-store";
import { resolveRequestOrigin } from "@/lib/request-origin";

export async function GET(request: Request) {
  const requestOrigin = resolveRequestOrigin(
    request,
    process.env.BETTER_AUTH_URL?.trim() || "http://localhost:3000"
  );
  const runtimeConfig = await resolveSsoAuthConfigForRequest({
    origin: requestOrigin,
  });

  return NextResponse.json({
    emailPassword: true,
    ssoCas: runtimeConfig.ssoEnabled,
    ssoReady: runtimeConfig.isReady,
  });
}
