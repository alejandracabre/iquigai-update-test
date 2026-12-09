import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { crmBasePath } from "@/lib/config";
import { skipsCrmSession } from "@/lib/proxy-public";
import { rootDiscoveryTarget } from "@/lib/root-discovery";
import { crmPublicUrl, fromPublicSite } from "@/lib/public-url";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (skipsCrmSession(path, crmBasePath())) {
    const target = rootDiscoveryTarget(path, crmBasePath());
    const response = target ? NextResponse.rewrite(new URL(target, request.url)) : NextResponse.next();
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const signedIn = await verifySessionToken(token, process.env.APP_SECRET);
  if (!signedIn) return redirectTo(request, loginLocation(request));

  const response = NextResponse.next();
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

function loginLocation(request: NextRequest): string {
  const next = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  const query = next !== "/" ? `?next=${encodeURIComponent(next)}` : "";
  if (fromPublicSite(request.headers.get("x-forwarded-host"))) return `${crmPublicUrl()}/login${query}`;
  return `/crm/login${query}`;
}

function redirectTo(request: NextRequest, location: string) {
  const target = location.startsWith("/") ? new URL(location, request.url) : location;
  const redirect = NextResponse.redirect(target, 307);
  redirect.headers.set("X-Robots-Tag", "noindex, nofollow");
  return redirect;
}

export const config = {
  matcher: ["/", "/((?!_next/|favicon.ico).*)"],
};
