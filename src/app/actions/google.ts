"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { googleClientCheckResult, googleClientProblem } from "@/lib/google-client-rules";
import { googleCredentials } from "@/lib/google-credentials";
import { googleCallbackUrl } from "@/lib/public-url";
import { seal } from "@/lib/seal";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export type GoogleClientState = { ok: boolean; message: string; clientId?: string } | null;

async function signedIn(): Promise<boolean> {
  const jar = await cookies();
  return verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
}

// Checks a client id and secret with Google without signing anyone in.
async function checkWithGoogle(clientId: string, clientSecret: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: "crm-connection-check",
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: googleCallbackUrl(),
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    let body: { error?: unknown } = {};
    try {
      body = (await response.json()) as { error?: unknown };
    } catch {
      body = {};
    }
    return googleClientCheckResult(response.status, body);
  } catch {
    return { ok: false, detail: "Google could not be reached. Try again." };
  }
}

export async function saveGoogleClient(_previous: GoogleClientState, formData: FormData): Promise<GoogleClientState> {
  if (!(await signedIn())) return { ok: false, message: "Log in again, then save." };
  const secret = process.env.APP_SECRET;
  if (!secret) return { ok: false, message: "APP_SECRET is missing, so the CRM cannot store Google keys safely." };
  const clientId = String(formData.get("clientId") ?? "").trim();
  const clientSecret = String(formData.get("clientSecret") ?? "").trim();
  const problem = googleClientProblem(clientId, clientSecret);
  if (problem) return { ok: false, message: problem, clientId };
  const check = await checkWithGoogle(clientId, clientSecret);
  if (!check.ok) return { ok: false, message: check.detail, clientId };
  try {
    assertLocalWriteAllowed();
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "This database refuses writes." };
  }
  const data = { clientId: seal(clientId, secret), clientSecret: seal(clientSecret, secret) };
  await db.googleClient.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  revalidatePath("/settings");
  return { ok: true, message: "Saved. Google accepted the Client ID and secret. Now click Connect Google." };
}

export async function testGoogleClient(): Promise<{ ok: boolean; detail: string }> {
  if (!(await signedIn())) return { ok: false, detail: "Log in again, then test." };
  const credentials = await googleCredentials();
  if (!credentials) return { ok: false, detail: "No Google client is saved yet." };
  return checkWithGoogle(credentials.clientId, credentials.clientSecret);
}

export async function removeGoogleClient(): Promise<void> {
  if (!(await signedIn())) return;
  assertLocalWriteAllowed();
  await db.googleClient.deleteMany({ where: { id: 1 } });
  revalidatePath("/settings");
}
