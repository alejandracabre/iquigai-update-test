import { connection } from "next/server";
import { cookies } from "next/headers";
import { buildBackupZip } from "@/lib/backup";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export const maxDuration = 60;

export async function GET() {
  await connection();
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) return Response.json({ error: "Sign in first" }, { status: 401 });
  const zip = await buildBackupZip();
  const day = new Date().toISOString().slice(0, 10);
  return new Response(Buffer.from(zip), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="iquigai-crm-${day}.zip"`,
      "cache-control": "no-store",
    },
  });
}
