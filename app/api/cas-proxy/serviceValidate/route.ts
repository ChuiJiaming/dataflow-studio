import { resolveSsoAuthConfigForRequest } from "@/lib/sso-config-store";
import { resolveCasServiceUrl } from "@/lib/sso-cas-runtime";
import { resolveRequestOrigin } from "@/lib/request-origin";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const ticket = requestUrl.searchParams.get("ticket");

  if (!ticket) {
    return new Response("CAS ticket is required.", {
      status: 400,
      headers: {
        "content-type": "text/plain; charset=utf-8",
      },
    });
  }

  const requestOrigin = resolveRequestOrigin(
    request,
    process.env.BETTER_AUTH_URL?.trim() || "http://localhost:3000"
  );
  const runtimeConfig = await resolveSsoAuthConfigForRequest({
    origin: requestOrigin,
  });

  if (!runtimeConfig.ssoEnabled || !runtimeConfig.isReady || !runtimeConfig.casValidateUrl) {
    return new Response("CAS is disabled or not configured.", {
      status: 403,
      headers: {
        "content-type": "text/plain; charset=utf-8",
      },
    });
  }

  const upstreamUrl = new URL(runtimeConfig.casValidateUrl);
  const rawService = requestUrl.searchParams.get("service");
  const serviceUrl = resolveCasServiceUrl(rawService, runtimeConfig.casRedirectUri);
  upstreamUrl.searchParams.set("service", serviceUrl);
  upstreamUrl.searchParams.set("ticket", ticket);

  for (const [key, value] of requestUrl.searchParams.entries()) {
    if (key === "service" || key === "ticket") {
      continue;
    }
    upstreamUrl.searchParams.append(key, value);
  }

  try {
    const upstreamResponse = await fetch(upstreamUrl.toString(), {
      method: "GET",
      headers: {
        Accept: "application/xml,text/xml;q=0.9,*/*;q=0.8",
      },
      cache: "no-store",
    });
    const body = await upstreamResponse.text();

    return new Response(body, {
      status: upstreamResponse.status,
      headers: {
        "content-type":
          upstreamResponse.headers.get("content-type") ||
          "application/xml; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  } catch {
    return new Response("CAS validate request failed.", {
      status: 502,
      headers: {
        "content-type": "text/plain; charset=utf-8",
      },
    });
  }
}
