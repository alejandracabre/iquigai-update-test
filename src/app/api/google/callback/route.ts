import { connection, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { GOOGLE_STATE_COOKIE, googleRedirectUri } from "@/lib/google";
import { googleCredentials } from "@/lib/google-credentials";
import { loginRedirect, requestHosts, settingsRedirect } from "@/lib/google-flow";
import { seal } from "@/lib/seal";
import { safeEqual, SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export async function GET(request: NextRequest) {
  await connection();
  const url = new URL(request.url);
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) return loginRedirect(request);
  const credentials = await googleCredentials();
  if (!credentials) return settingsRedirect(request, "config");

  const expected = jar.get(GOOGLE_STATE_COOKIE)?.value ?? "";
  const state = url.searchParams.get("state") ?? "";
  if (!expected || !state || !safeEqual(expected, state)) return settingsRedirect(request, "state");
  if (url.searchParams.get("error")) return settingsRedirect(request, "denied");

  const redirectUri = googleRedirectUri(requestHosts(request));
  const code = url.searchParams.get("code");
  if (!redirectUri || !code) return settingsRedirect(request, "exchange");

  const saved = await exchange(code, redirectUri, credentials.clientId, credentials.clientSecret);
  if (saved === "refresh") return settingsRedirect(request, "refresh");
  if (!saved) return settingsRedirect(request, "exchange");

  await db.googleToken.upsert({
    where: { id: 1 },
    create: { id: 1, ...saved },
    update: saved,
  });
  // A fresh sign-in clears an old "reconnect" or failed check.
  await db.syncState.updateMany({ where: { id: 1 }, data: { lastGoogleCheckError: null } });
  return settingsRedirect(request, "connected");
}

async function exchange(code: string, redirectUri: string, clientId: string, clientSecret: string) {
  const appSecret = process.env.APP_SECRET;
  if (!appSecret) return null;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!response.ok) return null;
  let json: { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
  try {
    json = (await response.json()) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
  } catch {
    return null;
  }
  if (typeof json.access_token !== "string") return null;
  if (typeof json.refresh_token !== "string") return "refresh" as const;
  const expiresIn = typeof json.expires_in === "number" ? json.expires_in : 3600;
  return {
    accessToken: seal(json.access_token, appSecret),
    refreshToken: seal(json.refresh_token, appSecret),
    expiresAt: new Date(Date.now() + expiresIn * 1000),
  };
}
