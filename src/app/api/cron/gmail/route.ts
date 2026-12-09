import { connection } from "next/server";
import { syncGmail } from "@/lib/gmail-sync";
import { safeEqual } from "@/lib/session";

export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!secret || !token || !safeEqual(token, secret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await syncGmail();
  return Response.json({ ok: true, created: result.created, cost: result.cost });
}
