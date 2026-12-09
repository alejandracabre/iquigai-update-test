import { registrationName, registrationProblem, registrationUris } from "@/lib/mcp-auth";
import { registerOauthClient } from "@/lib/mcp-store";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const problem = registrationProblem(body);
  if (problem) return Response.json({ error: "invalid_client_metadata", error_description: problem }, { status: 400 });
  const redirectUris = registrationUris(body);
  const clientId = await registerOauthClient(registrationName(body), redirectUris);
  return Response.json(
    {
      client_id: clientId,
      client_name: registrationName(body),
      redirect_uris: redirectUris,
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
