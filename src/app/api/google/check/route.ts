import { connection, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { checkConnection, type CheckKind } from "@/lib/connection-check";
import { sameOriginPost } from "@/lib/google-flow";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export async function POST(request: NextRequest) {
  await connection();
  if (!sameOriginPost(request)) return Response.json({ ok: false, detail: "Try that from the settings page." }, { status: 403 });
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) return Response.json({ ok: false, detail: "Sign in first." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { kind?: string } | null;
  const kind = body?.kind;
  if (kind !== "google" && kind !== "mail" && kind !== "calendar") {
    return Response.json({ ok: false, detail: "Unknown check." }, { status: 400 });
  }
  const result = await checkConnection(kind as CheckKind);
  return Response.json(result);
}
