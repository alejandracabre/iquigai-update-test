import { callTool, publishedTools, type McpAccess, type McpDeps } from "@/lib/mcp-tools";

export const MCP_PROTOCOL = "2025-03-26";
const INSTRUCTIONS_URI = "crm://instructions";

export type RpcRequest = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: unknown;
};

export type RpcResponse = { status: number; body: Record<string, unknown> | null };

export async function handleMcpRpc(
  request: RpcRequest,
  access: McpAccess,
  deps: McpDeps,
  serverName: string,
  toolAccess: string | null = null,
): Promise<RpcResponse> {
  if (request.jsonrpc !== "2.0" || !request.method) {
    return { status: 400, body: rpcError(request.id ?? null, -32600, "Invalid request.") };
  }
  if (request.id === undefined) return { status: 202, body: null };

  if (request.method === "initialize") {
    const params = asRecord(request.params);
    const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : MCP_PROTOCOL;
    const protocolVersion = asked === "2025-06-18" || asked === MCP_PROTOCOL ? asked : MCP_PROTOCOL;
    return {
      status: 200,
      body: rpcResult(request.id, {
        protocolVersion,
        capabilities: { tools: {}, prompts: {}, resources: {} },
        serverInfo: { name: serverName, version: "1.0.0" },
        instructions: await deps.instructions(),
      }),
    };
  }
  if (request.method === "ping") return { status: 200, body: rpcResult(request.id, {}) };
  if (request.method === "tools/list") {
    return {
      status: 200,
      body: rpcResult(request.id, {
        tools: publishedTools(await deps.pipelineSettings()),
      }),
    };
  }
  if (request.method === "tools/call") {
    const params = asRecord(request.params);
    const name = typeof params.name === "string" ? params.name : "";
    const result = await callTool(name, params.arguments, access, deps, toolAccess);
    return {
      status: 200,
      body: rpcResult(request.id, {
        content: [{ type: "text", text: JSON.stringify(result.data) }],
        isError: result.isError,
      }),
    };
  }
  if (request.method === "prompts/list") {
    return { status: 200, body: rpcResult(request.id, { prompts: [{ name: "instructions", description: "How to use this CRM." }] }) };
  }
  if (request.method === "prompts/get") {
    const text = await deps.instructions();
    return {
      status: 200,
      body: rpcResult(request.id, { description: "How to use this CRM.", messages: [{ role: "user", content: { type: "text", text } }] }),
    };
  }
  if (request.method === "resources/list") {
    return {
      status: 200,
      body: rpcResult(request.id, { resources: [{ uri: INSTRUCTIONS_URI, name: "instructions", mimeType: "text/plain" }] }),
    };
  }
  if (request.method === "resources/read") {
    const params = asRecord(request.params);
    if (params.uri !== INSTRUCTIONS_URI) return { status: 200, body: rpcError(request.id, -32002, "Unknown resource.") };
    const text = await deps.instructions();
    return { status: 200, body: rpcResult(request.id, { contents: [{ uri: INSTRUCTIONS_URI, mimeType: "text/plain", text }] }) };
  }
  return { status: 200, body: rpcError(request.id, -32601, "Unknown method.") };
}

function rpcResult(id: string | number | null, result: unknown): Record<string, unknown> {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: string | number | null, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}
