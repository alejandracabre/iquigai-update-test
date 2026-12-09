// Pure Google client rules. No database import, so tests and client
// components can use this file.

export type GoogleCredentials = { clientId: string; clientSecret: string; source: "env" | "settings" };

type Env = Record<string, string | undefined>;

export const GOOGLE_RECONNECT_ERROR = "Google sign-in expired. Reconnect Google.";

// Environment variables win when both are set.
export function envGoogleCredentials(env: Env = process.env): GoogleCredentials | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, source: "env" };
}

// A client id from Google Cloud ends with .apps.googleusercontent.com.
export function googleClientProblem(clientId: string, clientSecret: string): string | null {
  const id = clientId.trim();
  const secret = clientSecret.trim();
  if (!id || !secret) return "Paste both the Client ID and the Client secret.";
  if (/\s/.test(id) || /\s/.test(secret)) return "Remove the spaces or line breaks from what you pasted.";
  if (!id.endsWith(".apps.googleusercontent.com")) return "The Client ID should end with .apps.googleusercontent.com. Copy it again from Google Cloud.";
  if (secret.length < 20) return "The Client secret looks too short. Copy it again from Google Cloud.";
  return null;
}

// Google answers a made-up authorization code with invalid_grant when the
// client id and secret are right, and with invalid_client when they are not.
export function googleClientCheckResult(status: number, body: { error?: unknown; error_description?: unknown }): { ok: boolean; detail: string } {
  const error = typeof body.error === "string" ? body.error : "";
  if (error === "invalid_grant") return { ok: true, detail: "Google accepted the Client ID and secret." };
  if (error === "invalid_client" || error === "unauthorized_client") {
    return { ok: false, detail: "Google rejected the Client ID or secret. Copy both again from Google Cloud > Clients." };
  }
  if (status >= 500) return { ok: false, detail: "Google could not be reached. Try again." };
  return { ok: false, detail: "Google did not accept this client. Check that it is a Web application client." };
}
