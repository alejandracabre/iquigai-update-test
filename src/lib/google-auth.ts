import { backgroundWrite } from "@/lib/database-host";
import { db } from "@/lib/db";
import { GOOGLE_RECONNECT_ERROR } from "@/lib/google-client-rules";
import { googleCredentials } from "@/lib/google-credentials";
import { openSeal, seal } from "@/lib/seal";

export async function googleAccessToken(options?: { refresh?: boolean }): Promise<string | null> {
  const secret = process.env.APP_SECRET;
  const credentials = await googleCredentials();
  if (!secret || !credentials) return null;
  const { clientId, clientSecret } = credentials;
  const row = await db.googleToken.findUnique({ where: { id: 1 } });
  if (!row) return null;
  if (row.expiresAt.getTime() > Date.now() + 60_000) return openSeal(row.accessToken, secret);
  if (options?.refresh === false) return null;

  const refresh = openSeal(row.refreshToken, secret);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refresh,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) {
    await markReconnectIfExpired(response);
    return null;
  }
  let json: { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
  try {
    json = (await response.json()) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
  } catch {
    return null;
  }
  if (typeof json.access_token !== "string") return null;
  const expiresIn = typeof json.expires_in === "number" ? json.expires_in : 3600;
  const accessToken = json.access_token;
  await backgroundWrite(() =>
    db.googleToken.update({
      where: { id: 1 },
      data: {
        accessToken: seal(accessToken, secret),
        refreshToken: typeof json.refresh_token === "string" ? seal(json.refresh_token, secret) : row.refreshToken,
        expiresAt: new Date(Date.now() + expiresIn * 1000),
      },
    }),
  );
  return json.access_token;
}

// Google answers invalid_grant when the refresh token expired or was revoked.
// Apps left in Testing get tokens that last 7 days, so this is the usual case.
async function markReconnectIfExpired(response: Response) {
  let error = "";
  try {
    const body = (await response.json()) as { error?: unknown };
    error = typeof body.error === "string" ? body.error : "";
  } catch {
    return;
  }
  if (error !== "invalid_grant") return;
  await backgroundWrite(() =>
    db.syncState.upsert({
      where: { id: 1 },
      create: { id: 1, lastGoogleCheckAt: new Date(), lastGoogleCheckError: GOOGLE_RECONNECT_ERROR },
      update: { lastGoogleCheckAt: new Date(), lastGoogleCheckError: GOOGLE_RECONNECT_ERROR },
    }),
  );
}
