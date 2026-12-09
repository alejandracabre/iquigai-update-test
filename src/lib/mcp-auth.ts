import { safeEqual } from "@/lib/session";
import { scrubLog } from "@/lib/redact";

export const TOKEN_DAYS = 90;
export const TOKEN_TTL_MS = TOKEN_DAYS * 24 * 60 * 60 * 1000;
export const TOKEN_TTL_SECONDS = TOKEN_DAYS * 24 * 60 * 60;
export const AUTH_CODE_TTL_MS = 10 * 60 * 1000;

const PUBLISHED_HOSTS = ["claude.ai", "claude.com", "anthropic.com"];

export type PasswordDecision = "config" | "rate" | "password" | "ok";

export function tokenExpiresAt(from = new Date()): Date {
  return new Date(from.getTime() + TOKEN_TTL_MS);
}

export function passwordPageDecision(input: { limited: boolean; configured: boolean; passwordOk: boolean }): PasswordDecision {
  if (!input.configured) return "config";
  if (input.limited) return "rate";
  if (!input.passwordOk) return "password";
  return "ok";
}

export async function samePassword(attempt: string, expected: string): Promise<boolean> {
  return safeEqual(await digest(attempt), await digest(expected));
}

export async function hashSecret(value: string): Promise<string> {
  return digest(value);
}

export function newSecret(prefix: string): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `${prefix}${Buffer.from(bytes).toString("base64url")}`;
}

export async function pkceMatches(verifier: string, challenge: string): Promise<boolean> {
  if (!verifier || !challenge) return false;
  const digestBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return safeEqual(Buffer.from(digestBytes).toString("base64url"), challenge);
}

export function scrubMcpResult(value: unknown): unknown {
  return scrubLog(value);
}

export type OauthQuery = {
  responseType: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  state: string;
  resource: string;
};

export function oauthRequestProblem(query: OauthQuery): string | null {
  if (query.responseType !== "code") return "This connection link is not valid.";
  if (!query.clientId || !query.redirectUri || !query.codeChallenge) return "This connection link is not valid.";
  if (query.codeChallengeMethod !== "S256") return "This connection link is not valid.";
  if (!acceptableRedirect(query.redirectUri)) return "That redirect address is not allowed.";
  return null;
}

export function acceptableRedirect(uri: string): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
}

export function registrationProblem(body: unknown): string | null {
  const record = asRecord(body);
  if (!record) return "The client registration is not valid.";
  const uris = record.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10) return "The client registration is not valid.";
  if (!uris.every((uri) => typeof uri === "string" && acceptableRedirect(uri))) return "That redirect address is not allowed.";
  const name = record.client_name;
  if (name !== undefined && (typeof name !== "string" || name.trim().length > 80)) return "The client registration is not valid.";
  return null;
}

export function registrationName(body: unknown): string {
  const record = asRecord(body);
  const name = record && typeof record.client_name === "string" ? record.client_name.trim() : "";
  return name || "Chat app";
}

export function registrationUris(body: unknown): string[] {
  const record = asRecord(body);
  const uris = record?.redirect_uris;
  return Array.isArray(uris) ? uris.filter((uri): uri is string => typeof uri === "string") : [];
}

export function publishedClientAllowed(clientId: string): boolean {
  let url: URL;
  try {
    url = new URL(clientId);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  return PUBLISHED_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
}

export function publishedRedirectOk(document: unknown, clientId: string, redirectUri: string): { name: string } | null {
  const record = asRecord(document);
  if (!record) return null;
  if (typeof record.client_id === "string" && record.client_id !== clientId) return null;
  const uris = record.redirect_uris;
  if (!Array.isArray(uris) || !uris.includes(redirectUri)) return null;
  const name = typeof record.client_name === "string" && record.client_name.trim() ? record.client_name.trim() : "Claude";
  return { name: name.slice(0, 80) };
}

export type McpDiscovery = {
  resource: string;
  resourceMetadataUrl: string;
  protectedResource: Record<string, unknown>;
  authorizationServer: Record<string, unknown>;
};

export function mcpDiscovery(publicUrl: string): McpDiscovery {
  const base = publicUrl.replace(/\/$/, "");
  const resource = `${base}/api/mcp`;
  const issuer = base;
  return {
    resource,
    resourceMetadataUrl: `${base}/.well-known/oauth-protected-resource`,
    protectedResource: {
      resource,
      authorization_servers: [issuer],
      bearer_methods_supported: ["header"],
      scopes_supported: ["read", "write"],
    },
    authorizationServer: {
      issuer,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/api/oauth/token`,
      registration_endpoint: `${base}/api/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["read", "write"],
    },
  };
}

export function wwwAuthenticate(publicUrl: string, error?: "invalid_token" | "invalid_request"): string {
  const metadata = mcpDiscovery(publicUrl).resourceMetadataUrl;
  const parts = [`Bearer resource_metadata="${metadata}"`];
  if (error) parts.push(`error="${error}"`);
  return parts.join(", ");
}

export function mcpUnauthorized(publicUrl: string, error?: "invalid_token" | "invalid_request"): Response {
  return Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Sign in required." } },
    { status: 401, headers: { "WWW-Authenticate": wwwAuthenticate(publicUrl, error), "Cache-Control": "no-store" } },
  );
}

export function authorizationRedirect(redirectUri: string, code: string, state: string): string {
  const url = new URL(redirectUri);
  url.searchParams.set("code", code);
  if (state) url.searchParams.set("state", state);
  return url.toString();
}

export function apexAuthorizationMetadata(publicUrl: string): string {
  const url = new URL(publicUrl);
  const path = url.pathname.replace(/^\//, "").replace(/\/$/, "");
  return `${url.origin}/.well-known/oauth-authorization-server${path ? `/${path}` : ""}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

async function digest(value: string): Promise<string> {
  const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
