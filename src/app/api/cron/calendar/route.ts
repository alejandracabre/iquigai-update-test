import { connection } from "next/server";
import { syncCalendar } from "@/lib/google-calendar";
import { safeEqual } from "@/lib/session";

export const maxDuration = 60;

export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!secret || !token || !safeEqual(token, secret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  await syncCalendar();
  return Response.json({ ok: true });
}
