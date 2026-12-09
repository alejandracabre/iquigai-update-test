import { anthropicApiKey, redactSecret } from "@/lib/anthropic-key";
import { assertLocalWriteAllowed, previewReadOnly } from "@/lib/database-host";
import { db } from "@/lib/db";
import { checkAi } from "@/lib/gmail-ai";
import { gmailAddress } from "@/lib/gmail-api";
import { googleAccessToken } from "@/lib/google-auth";
import { plainSyncError } from "@/lib/sync-error";

export type CheckKind = "google" | "mail" | "calendar";

export async function checkConnection(kind: CheckKind): Promise<{ ok: boolean; detail: string }> {
  const result = await runCheck(kind);
  await rememberCheck(kind, result).catch((error) => {
    const detail = error instanceof Error ? error.message : "";
    console.error(`connection check: ${redactSecret(detail).slice(0, 300)}`);
  });
  return result;
}

export async function readGrantedScopes(access: string): Promise<string[]> {
  const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(access)}`);
  if (!response.ok) return [];
  const body = (await response.json()) as { scope?: string };
  return typeof body.scope === "string" ? body.scope.split(" ").filter(Boolean) : [];
}

async function runCheck(kind: CheckKind): Promise<{ ok: boolean; detail: string }> {
  try {
    if (kind === "google") {
      const email = await gmailAddress(await token());
      return { ok: true, detail: `OK, connected as ${email}` };
    }
    if (kind === "mail") {
      if (!anthropicApiKey()) return { ok: false, detail: "AI key missing" };
      await gmailAddress(await token());
      await checkAi();
      return { ok: true, detail: "OK" };
    }
    const access = await token();
    const response = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1", {
      headers: { Authorization: `Bearer ${access}` },
    });
    if (response.status === 401) throw new Error("Google is not connected");
    if (response.status === 403) throw new Error("Calendar access was not granted. Connect Google again.");
    if (!response.ok) throw new Error("Calendar request failed");
    return { ok: true, detail: "OK" };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    console.error(`${kind} check: ${redactSecret(detail).slice(0, 300)}`);
    const area = kind === "calendar" ? "calendar" : kind === "google" ? "google" : "mail";
    return { ok: false, detail: plainSyncError(error, area) };
  }
}

async function rememberCheck(kind: CheckKind, result: { ok: boolean; detail: string }) {
  // A read-only preview still shows the result; it just does not keep it.
  if (previewReadOnly()) return;
  assertLocalWriteAllowed();
  const now = new Date();
  const error = result.ok ? null : result.detail;
  const data =
    kind === "google"
      ? { lastGoogleCheckAt: now, lastGoogleCheckError: error }
      : kind === "mail"
        ? { lastMailCheckAt: now, lastMailCheckError: error, ...(result.ok ? { lastGmailError: null, lastGmailErrorAt: null } : {}) }
        : { lastCalendarCheckAt: now, lastCalendarCheckError: error, ...(result.ok ? { lastCalendarError: null, lastCalendarErrorAt: null } : {}) };
  await db.syncState.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
}

async function token(): Promise<string> {
  const access = await googleAccessToken();
  if (!access) throw new Error("Google is not connected");
  return access;
}
