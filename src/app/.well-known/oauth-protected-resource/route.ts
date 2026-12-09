import { crmConfig } from "@/lib/config";
import { mcpDiscovery } from "@/lib/mcp-auth";

export function GET() {
  return Response.json(mcpDiscovery(crmConfig().publicUrl).protectedResource, {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
