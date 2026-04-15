function normalizeOrigin(value: string) {
  return value.trim().replace(/\/$/, "");
}

function splitForwardedValue(value: string | null) {
  if (!value) {
    return "";
  }
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)[0] || "";
}

function safeHttpOrigin(raw: string) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return normalizeOrigin(parsed.origin);
    }
  } catch {
    return null;
  }
  return null;
}

export function resolveRequestOrigin(request: Request | undefined, fallbackOrigin: string) {
  const normalizedFallback = normalizeOrigin(fallbackOrigin);

  const originHeader = request?.headers.get("origin")?.trim();
  if (originHeader) {
    const parsedOrigin = safeHttpOrigin(originHeader);
    if (parsedOrigin) {
      return parsedOrigin;
    }
  }

  const forwardedProto = splitForwardedValue(request?.headers.get("x-forwarded-proto") ?? null);
  const forwardedHost = splitForwardedValue(request?.headers.get("x-forwarded-host") ?? null);
  if (forwardedHost) {
    const protocol = forwardedProto === "https" ? "https" : "http";
    const parsedOrigin = safeHttpOrigin(`${protocol}://${forwardedHost}`);
    if (parsedOrigin) {
      return parsedOrigin;
    }
  }

  const hostHeader = request?.headers.get("host")?.trim();
  if (hostHeader) {
    const protocol = forwardedProto === "https" ? "https" : "http";
    const parsedOrigin = safeHttpOrigin(`${protocol}://${hostHeader}`);
    if (parsedOrigin) {
      return parsedOrigin;
    }
  }

  if (request?.url) {
    const parsedOrigin = safeHttpOrigin(request.url);
    if (parsedOrigin) {
      return parsedOrigin;
    }
  }

  return normalizedFallback;
}

