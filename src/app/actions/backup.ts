"use server";

import { cookies } from "next/headers";
import { buildBackupZip } from "@/lib/backup";
import { storeWeeklyBackup } from "@/lib/blob-backup";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export async function runBackupNow(): Promise<{ stored: true; bytes: number; dropped: number }> {
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) throw new Error("Sign in first.");
  const zip = await buildBackupZip();
  const result = await storeWeeklyBackup(zip);
  if (!result.stored) throw new Error(result.reason ?? "The backup was not stored.");
  return { stored: true, bytes: zip.byteLength, dropped: result.dropped };
}
