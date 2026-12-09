import { crmConfig } from "@/lib/config";
import { loadGeneralSettings } from "@/lib/general-settings";
import { mcpUnauthorized } from "@/lib/mcp-auth";
import { handleMcpRpc, type RpcRequest } from "@/lib/mcp-protocol";
import { runWithMcpActor } from "@/lib/mcp-activity";
import { connectionForToken, markConnectionUsed, mcpDependencies } from "@/lib/mcp-store";

export const maxDuration = 60;

export async function POST(request: Request) {
  const connection = await openConnection(request);
  if (connection instanceof Response) return connection;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request." } }, { status: 400 });
  }
  const result = await runWithMcpActor({ id: connection.id, name: connection.name }, async () =>
    handleMcpRpc(body as RpcRequest, connection.access, await mcpDependencies(), (await loadGeneralSettings()).name, connection.toolAccess),
  );
  await markConnectionUsed(connection.id);
  if (!result.body) return new Response(null, { status: result.status });
  return Response.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const connection = await openConnection(request);
  if (connection instanceof Response) return connection;
  return methodNotAllowed();
}

export async function DELETE(request: Request) {
  const connection = await openConnection(request);
  if (connection instanceof Response) return connection;
  return methodNotAllowed();
}

async function openConnection(request: Request) {
  const token = bearer(request);
  if (!token) return mcpUnauthorized(crmConfig().publicUrl);
  const connection = await connectionForToken(token).catch(() => null);
  if (!connection) return mcpUnauthorized(crmConfig().publicUrl, "invalid_token");
  return connection;
}

function methodNotAllowed() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}
