import { originAllowed } from "@/lib/config";
import { crmPublicUrl, fromPublicSite } from "@/lib/public-url";

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.labels",
  "https://www.googleapis.com/auth/calendar.events",
] as const;

export const GOOGLE_SCOPE_LABELS: Record<(typeof GOOGLE_SCOPES)[number], { label: string; group: "mail" | "calendar" }> = {
  "https://www.googleapis.com/auth/gmail.readonly": { label: "Read mail", group: "mail" },
  "https://www.googleapis.com/auth/gmail.compose": { label: "Create drafts", group: "mail" },
  "https://www.googleapis.com/auth/gmail.labels": { label: "Label threads", group: "mail" },
  "https://www.googleapis.com/auth/calendar.events": { label: "Calendar events", group: "calendar" },
};

export const GOOGLE_STATE_COOKIE = "google_oauth_state";

export async function googleConnected(): Promise<boolean> {
  const { db } = await import("@/lib/db");
  const row = await db.googleToken.findUnique({ where: { id: 1 }, select: { id: true } });
  return row !== null;
}

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.APP_SECRET);
}

export function googleRedirectUri(input: { host: string | null; forwardedHost: string | null }): string | null {
  if (fromPublicSite(input.forwardedHost) || fromPublicSite(input.host)) {
    return `${crmPublicUrl()}/api/google/callback`;
  }
  const raw = (input.forwardedHost || input.host || "").split(",")[0]?.trim().toLowerCase() ?? "";
  if (!raw || raw.includes("/") || raw.includes(" ") || raw.includes("@")) return null;
  const hostname = raw.split(":")[0] ?? "";
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return `http://${raw}/crm/api/google/callback`;
  }
  if (originAllowed(hostname)) {
    return `https://${hostname}/crm/api/google/callback`;
  }
  return null;
}

export function googleAuthUrl(redirectUri: string, state: string, clientId: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("scope", GOOGLE_SCOPES.join(" "));
  url.searchParams.set("state", state);
  return url.toString();
}
