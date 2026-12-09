import { connection } from "next/server";
import { buildBackupZip } from "@/lib/backup";
import { storeWeeklyBackup } from "@/lib/blob-backup";
import { cronAuthorized } from "@/lib/cron-auth";

export const maxDuration = 60;

export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(process.env.CRON_SECRET, request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const zip = await buildBackupZip();
  const result = await storeWeeklyBackup(zip);
  return Response.json({ ok: result.stored, stored: result.stored, dropped: result.dropped, reason: result.reason ?? null });
}
