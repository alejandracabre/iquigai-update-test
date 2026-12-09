import assert from "node:assert/strict";
import test from "node:test";
import { LOCK_WINDOW_MS, MAX_TRIES, recordFailure, tooManyAttempts } from "./rate-limit";
import {
  TOKEN_DAYS,
  acceptableRedirect,
  apexAuthorizationMetadata,
  mcpDiscovery,
  mcpUnauthorized,
  passwordPageDecision,
  pkceMatches,
  publishedClientAllowed,
  publishedRedirectOk,
  registrationProblem,
  scrubMcpResult,
  tokenExpiresAt,
  wwwAuthenticate,
} from "./mcp-auth";

test("a token lasts 90 days", () => {
  const from = new Date("2026-12-04T15:00:00.000Z");
  assert.equal(TOKEN_DAYS, 90);
  assert.equal(tokenExpiresAt(from).getTime() - from.getTime(), 90 * 24 * 60 * 60 * 1000);
});

test("the password page stops after five tries", () => {
  const ip = `oauth:mcp-${Date.now()}`;
  for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) recordFailure(ip);
  assert.equal(tooManyAttempts(ip), true);
  assert.equal(LOCK_WINDOW_MS, 15 * 60 * 1000);
  assert.equal(passwordPageDecision({ limited: true, configured: true, passwordOk: true }), "rate");
  assert.equal(passwordPageDecision({ limited: false, configured: true, passwordOk: false }), "password");
  assert.equal(passwordPageDecision({ limited: false, configured: false, passwordOk: true }), "config");
  assert.equal(passwordPageDecision({ limited: false, configured: true, passwordOk: true }), "ok");
});

test("PKCE S256 matches the verifier", async () => {
  const verifier = "a".repeat(50);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = Buffer.from(digest).toString("base64url");
  assert.equal(await pkceMatches(verifier, challenge), true);
  assert.equal(await pkceMatches("other-verifier-value-with-enough-length", challenge), false);
});

test("OAuth discovery stays on the CRM path", () => {
  const discovery = mcpDiscovery("https://crm.example.com/crm");
  assert.equal(discovery.resource, "https://crm.example.com/crm/api/mcp");
  assert.equal(discovery.resourceMetadataUrl, "https://crm.example.com/crm/.well-known/oauth-protected-resource");
  const servers = discovery.protectedResource.authorization_servers as string[];
  assert.equal(servers[0], "https://crm.example.com/crm");
  const server = discovery.authorizationServer;
  for (const key of ["issuer", "authorization_endpoint", "token_endpoint", "registration_endpoint"]) {
    assert.equal(String(server[key]).startsWith("https://crm.example.com/crm"), true, key);
  }
  assert.match(wwwAuthenticate("https://crm.example.com/crm"), /resource_metadata="https:\/\/crm.example.com\/crm\/\.well-known\/oauth-protected-resource"/);
  assert.equal(apexAuthorizationMetadata("https://crm.example.com/crm"), "https://crm.example.com/.well-known/oauth-authorization-server/crm");
});

test("registration allows https and localhost only", () => {
  assert.equal(acceptableRedirect("https://claude.ai/api/mcp/auth_callback"), true);
  assert.equal(acceptableRedirect("http://localhost:3000/callback"), true);
  assert.equal(acceptableRedirect("http://example.com/callback"), false);
  assert.equal(registrationProblem({ client_name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] }), null);
  assert.equal(registrationProblem({ redirect_uris: ["http://example.com/callback"] }), "That redirect address is not allowed.");
});

test("a published Claude client id has to be an https document on Claude or Anthropic", () => {
  assert.equal(publishedClientAllowed("https://claude.ai/oauth/claude-ai-clients/claude-mcp.json"), true);
  assert.equal(publishedClientAllowed("https://evil.example/claude.ai"), false);
  assert.equal(publishedClientAllowed("crm_client_local"), false);
  assert.deepEqual(
    publishedRedirectOk(
      { client_id: "https://claude.ai/oauth/client.json", client_name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] },
      "https://claude.ai/oauth/client.json",
      "https://claude.ai/api/mcp/auth_callback",
    ),
    { name: "Claude" },
  );
  assert.equal(
    publishedRedirectOk({ redirect_uris: ["https://claude.ai/other"] }, "https://claude.ai/oauth/client.json", "https://claude.ai/api/mcp/auth_callback"),
    null,
  );
});

test("tool results drop passwords, tokens, and database urls", () => {
  const cleaned = scrubMcpResult({
    password: "secret",
    accessToken: "ya29.token",
    notes: "see postgres://user:secret@ep-example.example.net/neondb and Bearer abc.def",
  }) as { password: string; accessToken: string; notes: string };
  assert.equal(cleaned.password, "[redacted]");
  assert.equal(cleaned.accessToken, "[redacted]");
  assert.equal(cleaned.notes.includes("secret"), false);
  assert.equal(cleaned.notes.includes("abc.def"), false);
  assert.match(cleaned.notes, /postgres:\/\/\[redacted\]/);
  assert.match(cleaned.notes, /Bearer \[token\]/);
  const named = scrubMcpResult({ GoogleToken: "ya29.secret", APP_SECRET: "hunter2", notes: "visible" }) as {
    GoogleToken: string;
    APP_SECRET: string;
    notes: string;
  };
  assert.equal(named.GoogleToken, "[redacted]");
  assert.equal(named.APP_SECRET, "[redacted]");
  assert.equal(named.notes, "visible");
});

test("an unsigned MCP call is 401 with protected-resource metadata, not a redirect", async () => {
  const response = mcpUnauthorized("https://crm.example.com/crm");
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("location"), null);
  assert.match(response.headers.get("WWW-Authenticate") ?? "", /resource_metadata="https:\/\/crm.example.com\/crm\/\.well-known\/oauth-protected-resource"/);
  const body = (await response.json()) as { error?: { code?: number } };
  assert.equal(body.error?.code, -32001);
});
