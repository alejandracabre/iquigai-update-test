import { NextResponse, type NextRequest } from "next/server";
import { crmConfig, originAllowed } from "@/lib/config";
import { crmPublicUrl, fromPublicSite } from "@/lib/public-url";
import { GOOGLE_STATE_COOKIE } from "@/lib/google";

const cookie = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/crm",
};

export function requestHosts(request: NextRequest) {
  return {
    host: request.headers.get("host"),
    forwardedHost: request.headers.get("x-forwarded-host"),
  };
}

export function settingsRedirect(request: NextRequest, google: string, extra?: Record<string, string>) {
  const params = new URLSearchParams({ google });
  for (const [key, value] of Object.entries(extra ?? {})) params.set(key, value);
  const query = params.toString();
  const location = fromPublicSite(request.headers.get("x-forwarded-host"))
    ? `${crmPublicUrl()}/settings?${query}`
    : new URL(`/crm/settings?${query}`, request.url);
  const response = NextResponse.redirect(location, 303);
  response.cookies.set(GOOGLE_STATE_COOKIE, "", { ...cookie, maxAge: 0 });
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export function loginRedirect(request: NextRequest) {
  const location = fromPublicSite(request.headers.get("x-forwarded-host"))
    ? `${crmPublicUrl()}/login`
    : new URL("/crm/login", request.url);
  const response = NextResponse.redirect(location, 303);
  response.cookies.set(GOOGLE_STATE_COOKIE, "", { ...cookie, maxAge: 0 });
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export function stateCookie(response: NextResponse, state: string) {
  response.cookies.set(GOOGLE_STATE_COOKIE, state, { ...cookie, maxAge: 60 * 10 });
}

export function sameOriginPost(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ?? "";
  const host = request.headers.get("host")?.split(",")[0]?.trim() ?? "";
  const allowed = [forwarded, host, ...crmConfig().allowedOrigins];
  return allowed.includes(originHost) || originAllowed(originHost);
}
