import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const AUTH_SESSION_COOKIES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
] as const;

function hasSessionCookie(request: NextRequest) {
  return AUTH_SESSION_COOKIES.some((cookieName) => {
    const value = request.cookies.get(cookieName)?.value;
    return Boolean(value && value.trim().length > 0);
  });
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const loggedIn = hasSessionCookie(request);

  if (pathname === "/login" || pathname === "/no-permission") {
    return NextResponse.next();
  }

  if (!loggedIn) {
    const loginUrl = new URL("/login", request.url);
    const nextPath = `${pathname}${search}`;
    if (nextPath !== "/" && nextPath !== "/login") {
      loginUrl.searchParams.set("next", nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\..*).*)",
  ],
};
