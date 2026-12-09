import { exchangeAuthCode } from "@/lib/mcp-store";

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) return oauthError("invalid_request");
  if (String(form.get("grant_type") ?? "") !== "authorization_code") return oauthError("unsupported_grant_type");
  const result = await exchangeAuthCode({
    code: String(form.get("code") ?? ""),
    clientId: String(form.get("client_id") ?? ""),
    redirectUri: String(form.get("redirect_uri") ?? ""),
    verifier: String(form.get("code_verifier") ?? ""),
  }).catch(() => ({ error: "invalid_grant" as const }));
  if ("error" in result) return oauthError(result.error);
  return Response.json(
    { access_token: result.token, token_type: "Bearer", expires_in: result.expiresIn, scope: "read" },
    { headers: { "Cache-Control": "no-store" } },
  );
}

function oauthError(error: string) {
  return Response.json({ error }, { status: 400, headers: { "Cache-Control": "no-store" } });
}
