import { crmConfig } from "@/lib/config";
import { mcpDiscovery } from "@/lib/mcp-auth";

export function GET() {
  return Response.json(mcpDiscovery(crmConfig().publicUrl).authorizationServer, {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
