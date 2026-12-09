import { randomBytes } from "node:crypto";
import { connection, NextResponse, type NextRequest } from "next/server";
import { googleAuthUrl, googleRedirectUri } from "@/lib/google";
import { googleCredentials } from "@/lib/google-credentials";
import { requestHosts, settingsRedirect, stateCookie } from "@/lib/google-flow";

export async function GET(request: NextRequest) {
  await connection();
  const credentials = await googleCredentials();
  if (!credentials) return settingsRedirect(request, "config");
  const redirectUri = googleRedirectUri(requestHosts(request));
  if (!redirectUri) return settingsRedirect(request, "host");
  const clientId = credentials.clientId;
  const state = randomBytes(32).toString("hex");
  const response = NextResponse.redirect(googleAuthUrl(redirectUri, state, clientId));
  stateCookie(response, state);
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
