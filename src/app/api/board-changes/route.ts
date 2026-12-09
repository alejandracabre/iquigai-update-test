import { connection } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { mcpChangeNotice } from "@/lib/mcp-changes";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export async function GET(request: Request) {
  await connection();
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) return Response.json({ error: "Sign in first" }, { status: 401 });
  const sinceRaw = new URL(request.url).searchParams.get("since");
  const sinceDate = sinceRaw ? new Date(sinceRaw) : null;
  const since = sinceDate && !Number.isNaN(sinceDate.getTime()) ? sinceDate : null;
  if (!since) {
    const latest = await db.mcpActivity.findFirst({
      where: { undoneAt: null },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    return json({ changedAt: latest?.createdAt.toISOString() ?? null, count: 0, ids: [], name: null });
  }
  const rows = await db.mcpActivity.findMany({
    where: { undoneAt: null, createdAt: { gt: since } },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { createdAt: true, connectionName: true, recordId: true },
  });
  return json(
    mcpChangeNotice(
      rows.map((row) => ({
        createdAt: row.createdAt.toISOString(),
        connectionName: row.connectionName,
        recordId: row.recordId,
      })),
      since.toISOString(),
    ),
  );
}

function json(body: unknown) {
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}
