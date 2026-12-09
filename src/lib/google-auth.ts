import { db } from "@/lib/db";
import { openSeal, seal } from "@/lib/seal";

export async function googleAccessToken(options?: { refresh?: boolean }): Promise<string | null> {
  const secret = process.env.APP_SECRET;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!secret || !clientId || !clientSecret) return null;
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
  if (!response.ok) return null;
  let json: { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
  try {
    json = (await response.json()) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
  } catch {
    return null;
  }
  if (typeof json.access_token !== "string") return null;
  const expiresIn = typeof json.expires_in === "number" ? json.expires_in : 3600;
  await db.googleToken.update({
    where: { id: 1 },
    data: {
      accessToken: seal(json.access_token, secret),
      refreshToken: typeof json.refresh_token === "string" ? seal(json.refresh_token, secret) : row.refreshToken,
      expiresAt: new Date(Date.now() + expiresIn * 1000),
    },
  });
  return json.access_token;
}
