import { connection, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { scorePosting } from "@/app/actions/match";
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

  const body = (await request.json().catch(() => null)) as { recordId?: unknown; postingId?: unknown; force?: unknown } | null;
  const recordId = typeof body?.recordId === "string" ? body.recordId : "";
  const postingId = typeof body?.postingId === "string" ? body.postingId : "";
  if (!recordId || !postingId) return Response.json({ error: "Pick a role first." }, { status: 400 });

  try {
    return Response.json(await scorePosting(recordId, postingId, body?.force === true));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error(`match: ${redactSecret(detail).slice(0, 300)}`);
    const plain = plainEnrichError(error);
    return Response.json({ error: plain === "Enrichment did not finish. Try again." ? "Couldn't score that role." : plain }, { status: 400 });
  }
}
