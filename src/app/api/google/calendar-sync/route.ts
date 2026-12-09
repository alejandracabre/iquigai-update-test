import { connection, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { sameOriginPost, settingsRedirect } from "@/lib/google-flow";
import { syncCalendar } from "@/lib/google-calendar";
import { redactSecret } from "@/lib/redact";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  await connection();
  if (!sameOriginPost(request)) return new Response("Bad origin", { status: 403 });
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) return settingsRedirect(request, "config");
  try {
    await syncCalendar();
  } catch (error) {
    const message = redactSecret(error instanceof Error ? error.message : "Calendar sync did not finish. Try again.");
    console.error(`calendar sync: ${message}`);
    return settingsRedirect(request, message.includes("production") ? "mailblock" : "calendar");
  }
  return settingsRedirect(request, "synced");
}
