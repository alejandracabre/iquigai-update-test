import { connection, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { gmailSyncSize } from "@/lib/gmail-sync";
import { sameOriginPost } from "@/lib/google-flow";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export async function POST(request: NextRequest) {
  await connection();
  if (!sameOriginPost(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) return Response.json({ error: "Sign in first" }, { status: 401 });
  try {
    const count = await gmailSyncSize();
    return Response.json({ count });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not count mail";
    return Response.json({ error: message.includes("postgres://") ? "Could not count mail" : message }, { status: 400 });
  }
}
