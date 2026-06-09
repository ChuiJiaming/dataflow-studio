export function normalizeCasBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/$/, "");
}

export function resolveCasServiceUrl(rawService: string | null, casRedirectUri: string) {
  const targetUrl = new URL(casRedirectUri);

  if (!rawService) {
    return targetUrl.toString();
  }

  try {
    const incomingServiceUrl = new URL(rawService);
    const state = incomingServiceUrl.searchParams.get("state");
    if (state) {
      targetUrl.searchParams.set("state", state);
    }
  } catch {
    return targetUrl.toString();
  }

  return targetUrl.toString();
}
