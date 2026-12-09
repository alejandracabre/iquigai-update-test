import { connection, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { checkPmRoles, readPmRoles } from "@/app/actions/roles";
import { sameOriginPost } from "@/lib/google-flow";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { redactSecret } from "@/lib/redact";
import { plainEnrichError } from "@/lib/sync-error";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  await connection();
  if (!sameOriginPost(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) return Response.json({ error: "Sign in first" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { recordId?: unknown; read?: unknown; boardUrl?: unknown } | null;
  const recordId = typeof body?.recordId === "string" ? body.recordId : "";
  if (!recordId) return Response.json({ error: "Pick a card first." }, { status: 400 });

  try {
    const result = body?.read === true ? await readPmRoles(recordId) : await checkPmRoles(recordId, typeof body?.boardUrl === "string" ? body.boardUrl : undefined);
    return Response.json(result);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error(`roles: ${redactSecret(detail).slice(0, 300)}`);
    const plain = plainEnrichError(error);
    return Response.json({ error: plain === "Enrichment did not finish. Try again." ? "Couldn't check roles." : plain }, { status: 400 });
  }
}
