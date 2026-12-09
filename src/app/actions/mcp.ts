"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { fromPublicSite, publicPath } from "@/lib/public-url";
import { recordFailure, tooManyAttempts } from "@/lib/rate-limit";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import {
  authorizationRedirect,
  oauthRequestProblem,
  passwordPageDecision,
  samePassword,
  type OauthQuery,
} from "@/lib/mcp-auth";
import { revertMcpActivity } from "@/lib/mcp-activity";
import { clientForAuthorize, createBearerConnection, revokeConnection, saveAuthCode, setConnectionAccess, setConnectionToolMode } from "@/lib/mcp-store";

export async function createBearerToken(_prev: { token?: string; error?: string } | null, formData: FormData) {
  await requireSession();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Name this connection." };
  const created = await createBearerConnection(name);
  revalidatePath("/settings");
  return { token: created.token };
}

export async function allowConnectionWrites(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  const access = formData.get("access") === "write" ? "write" : "read";
  if (!id) return;
  await setConnectionAccess(id, access);
  revalidatePath("/settings");
}

export async function setMcpToolMode(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  const tool = String(formData.get("tool") ?? "");
  const mode = formData.get("mode") === "ask" ? "ask" : "allow";
  if (!id || !tool) return;
  await setConnectionToolMode(id, tool, mode);
  revalidatePath("/settings");
}

export async function undoMcpActivity(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await revertMcpActivity(id);
  revalidatePath("/settings");
  revalidatePath("/");
  revalidatePath("/today");
}

export async function revokeMcpConnection(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await revokeConnection(id);
  revalidatePath("/settings");
}

export async function approveOauth(formData: FormData) {
  const query = queryFrom(formData);
  const problem = oauthRequestProblem(query);
  if (problem) go(await headers(), "/oauth/authorize?error=invalid");
  const headerList = await headers();
  const expected = process.env.APP_PASSWORD;
  const ip = `oauth:${clientIp(headerList)}`;
  const limited = tooManyAttempts(ip);
  const passwordOk = Boolean(expected) && (await samePassword(String(formData.get("password") ?? ""), expected ?? ""));
  const decision = passwordPageDecision({ limited, configured: Boolean(expected && process.env.APP_SECRET), passwordOk });
  if (decision === "password") recordFailure(ip);
  if (decision !== "ok") go(headerList, `${authorizePath(query)}&error=${decision}`);
  const client = await clientForAuthorize(query.clientId, query.redirectUri);
  if (!client) go(headerList, `${authorizePath(query)}&error=invalid`);
  const code = await saveAuthCode({
    clientId: query.clientId,
    clientName: client.name,
    redirectUri: query.redirectUri,
    codeChallenge: query.codeChallenge,
  });
  redirect(authorizationRedirect(query.redirectUri, code, query.state));
}

function queryFrom(formData: FormData): OauthQuery {
  return {
    responseType: "code",
    clientId: String(formData.get("client_id") ?? ""),
    redirectUri: String(formData.get("redirect_uri") ?? ""),
    codeChallenge: String(formData.get("code_challenge") ?? ""),
    codeChallengeMethod: String(formData.get("code_challenge_method") ?? ""),
    state: String(formData.get("state") ?? ""),
    resource: String(formData.get("resource") ?? ""),
  };
}

function authorizePath(query: OauthQuery): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: query.clientId,
    redirect_uri: query.redirectUri,
    code_challenge: query.codeChallenge,
    code_challenge_method: query.codeChallengeMethod,
    state: query.state,
    resource: query.resource,
  });
  return `/oauth/authorize?${params.toString()}`;
}

async function requireSession() {
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) redirect("/login?next=/settings");
}

function go(headerList: Headers, path: string): never {
  if (fromPublicSite(headerList.get("x-forwarded-host"))) redirect(publicPath(path));
  redirect(path);
}

function clientIp(headerList: Headers): string {
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return headerList.get("x-real-ip") || "unknown";
}
