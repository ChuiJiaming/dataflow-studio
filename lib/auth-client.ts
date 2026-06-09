import { createAuthClient } from "better-auth/react";

function toAuthBaseURL(rawBaseUrl: string) {
  return rawBaseUrl.endsWith("/api/auth")
    ? rawBaseUrl
    : `${rawBaseUrl.replace(/\/$/, "")}/api/auth`;
}

function resolveAuthBaseURL() {
  const publicBaseUrl = process.env.NEXT_PUBLIC_BETTER_AUTH_URL?.trim();
  if (publicBaseUrl) {
    return toAuthBaseURL(publicBaseUrl);
  }

  if (typeof window !== "undefined") {
    return `${window.location.origin}/api/auth`;
  }

  const serverFallback = process.env.BETTER_AUTH_URL?.trim() || "http://localhost:3000";
  return toAuthBaseURL(serverFallback);
}

export const authClient = createAuthClient({
  baseURL: resolveAuthBaseURL(),
});
