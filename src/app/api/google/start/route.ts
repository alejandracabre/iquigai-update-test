import { randomBytes } from "node:crypto";
import { connection, NextResponse, type NextRequest } from "next/server";
import { googleAuthUrl, googleConfigured, googleRedirectUri } from "@/lib/google";
import { requestHosts, settingsRedirect, stateCookie } from "@/lib/google-flow";

export async function GET(request: NextRequest) {
  await connection();
  if (!googleConfigured()) return settingsRedirect(request, "config");
  const redirectUri = googleRedirectUri(requestHosts(request));
  if (!redirectUri) return settingsRedirect(request, "host");
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return settingsRedirect(request, "config");
  const state = randomBytes(32).toString("hex");
  const response = NextResponse.redirect(googleAuthUrl(redirectUri, state, clientId));
  stateCookie(response, state);
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
