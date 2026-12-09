import { connection, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { gmailSyncSize, syncGmail } from "@/lib/gmail-sync";
import { redactSecret } from "@/lib/redact";
import { sameOriginPost, settingsRedirect } from "@/lib/google-flow";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  await connection();
  if (!sameOriginPost(request)) return new Response("Bad origin", { status: 403 });
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) return settingsRedirect(request, "config");
  const wantsJson = (request.headers.get("content-type") ?? "").includes("application/json");
  let accepted = false;
  try {
    if (wantsJson) {
      const body = (await request.json()) as { accepted?: unknown };
      accepted = body.accepted === true;
    } else {
      const form = await request.formData();
      accepted = form.get("accepted") === "1";
    }
  } catch {
    accepted = false;
  }
  try {
    const count = await gmailSyncSize();
    if (count > 50 && !accepted) {
      return wantsJson ? Response.json({ error: "Accept the cost first." }, { status: 400 }) : settingsRedirect(request, "aicost");
    }
    const result = await syncGmail();
    if (wantsJson) return Response.json({ ok: true, items: result.read, cost: result.cost, created: result.created });
    const extra = result.read > 0 ? { items: String(result.read), cost: result.cost.toFixed(2) } : undefined;
    return settingsRedirect(request, "mail", extra);
  } catch (error) {
    const message = redactSecret(error instanceof Error ? error.message : "Mail sync did not finish. Try again.");
    console.error(`mail sync: ${message}`);
    if (wantsJson) return Response.json({ error: message }, { status: 400 });
    if (message.includes("monthly limit")) return settingsRedirect(request, "aiblock");
    return settingsRedirect(request, message.includes("production") ? "mailblock" : "mailfail");
  }
}
