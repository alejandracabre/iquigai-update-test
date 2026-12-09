import { connection, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { sameOriginPost, settingsRedirect } from "@/lib/google-flow";
import { openSeal } from "@/lib/seal";

export async function POST(request: NextRequest) {
  await connection();
  if (!sameOriginPost(request)) return new Response("Bad origin", { status: 403 });
  const row = await db.googleToken.findUnique({ where: { id: 1 } });
  if (row) {
    const secret = process.env.APP_SECRET;
    if (secret) {
      try {
        const refresh = openSeal(row.refreshToken, secret);
        await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: refresh }),
        });
      } catch {
        // The local token is still removed.
      }
    }
    await db.googleToken.delete({ where: { id: 1 } });
  }
  return settingsRedirect(request, "disconnected");
}
