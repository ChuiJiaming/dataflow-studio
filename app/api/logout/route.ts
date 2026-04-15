import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveSsoAuthConfigForRequest } from "@/lib/sso-config-store";

function appendSetCookies(from: Headers, to: Headers) {
  const headersWithGetSetCookie = from as Headers & {
    getSetCookie?: () => string[];
  };
  const setCookies = headersWithGetSetCookie.getSetCookie?.() || [];

  if (setCookies.length > 0) {
    for (const cookieValue of setCookies) {
      to.append("set-cookie", cookieValue);
    }
    return;
  }

  const singleSetCookie = from.get("set-cookie");
  if (singleSetCookie) {
    to.append("set-cookie", singleSetCookie);
  }
}

async function shouldUseCasLogout(request: NextRequest) {
  const sessionSnapshot = await auth.api
    .getSession({
      headers: request.headers,
    })
    .catch(() => null);

  const userId =
    sessionSnapshot &&
    typeof sessionSnapshot === "object" &&
    "user" in sessionSnapshot &&
    sessionSnapshot.user &&
    typeof sessionSnapshot.user === "object" &&
    "id" in sessionSnapshot.user &&
    typeof sessionSnapshot.user.id === "string"
      ? sessionSnapshot.user.id
      : null;

  if (!userId) {
    return false;
  }

  const linkedAccounts = await prisma.account.findMany({
    where: {
      userId,
      providerId: {
        in: ["cas", "credential"],
      },
    },
    select: {
      providerId: true,
    },
  });

  const hasCasAccount = linkedAccounts.some(
    (account) => account.providerId === "cas"
  );
  const hasCredentialAccount = linkedAccounts.some(
    (account) => account.providerId === "credential"
  );

  return hasCasAccount && !hasCredentialAccount;
}

function buildLogoutRedirectUrl(
  config: Awaited<ReturnType<typeof resolveSsoAuthConfigForRequest>>,
  useCasLogout: boolean
) {
  if (!useCasLogout || !config.ssoEnabled || !config.casLogoutUrl) {
    return `${config.origin}/login`;
  }

  const logoutUrl = new URL(config.casLogoutUrl);
  const serviceUrl = config.casLogoutServiceUrl?.trim();
  if (serviceUrl) {
    logoutUrl.searchParams.set("service", serviceUrl);
  }
  return logoutUrl.toString();
}

export async function GET(request: NextRequest) {
  const runtimeConfig = await resolveSsoAuthConfigForRequest({
    origin: request.nextUrl.origin,
  });
  const useCasLogout = await shouldUseCasLogout(request).catch(() => false);

  const redirectUrl = buildLogoutRedirectUrl(runtimeConfig, useCasLogout);
  const response = NextResponse.redirect(redirectUrl, 302);

  const signOutResponse = await (auth.api as { signOut: (params: unknown) => Promise<unknown> })
    .signOut({
      headers: request.headers,
      body: {},
      asResponse: true,
    })
    .catch(() => null);

  if (signOutResponse instanceof Response) {
    appendSetCookies(signOutResponse.headers, response.headers);
  }

  return response;
}
