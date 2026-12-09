import { Suspense } from "react";
import { approveOauth } from "@/app/actions/mcp";
import { connection } from "next/server";
import { ownerLabel } from "@/lib/config";
import { loadGeneralSettings } from "@/lib/general-settings";
import { oauthRequestProblem, type OauthQuery } from "@/lib/mcp-auth";
import { clientForAuthorize } from "@/lib/mcp-store";

const ERRORS: Record<string, string> = {
  password: "That password is not right.",
  rate: "Too many tries. Wait 15 minutes.",
  config: "Login is not configured yet.",
  invalid: "This connection link is not valid.",
};

export default function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-ink-muted">Loading...</p>}>
      <AuthorizeForm searchParams={searchParams} />
    </Suspense>
  );
}

async function AuthorizeForm({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = readQuery(params);
  const problem = oauthRequestProblem(query);
  const client = problem ? null : await clientForAuthorize(query.clientId, query.redirectUri);
  const errorKey = typeof params.error === "string" ? params.error : "";
  const error = ERRORS[errorKey] ?? (problem || !client ? ERRORS.invalid : "");
  await connection();
  const brand = await loadGeneralSettings();

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <form action={approveOauth} className="w-full max-w-sm rounded-lg bg-card p-6 shadow-paper">
        <h1 className="text-[20px] font-bold text-ink sm:text-[22px]">{brand.name}</h1>
        {brand.ownerSiteUrl ? (
          <a href={brand.ownerSiteUrl} className="text-xs text-ink-muted hover:text-accent">
            {ownerLabel(brand.ownerSiteUrl)}
          </a>
        ) : null}
        {client ? <p className="mt-4 text-sm text-ink">{client.name} wants to connect. This starts as read only.</p> : null}
        {client ? (
          <>
            <input type="hidden" name="client_id" value={query.clientId} />
            <input type="hidden" name="redirect_uri" value={query.redirectUri} />
            <input type="hidden" name="code_challenge" value={query.codeChallenge} />
            <input type="hidden" name="code_challenge_method" value={query.codeChallengeMethod} />
            <input type="hidden" name="state" value={query.state} />
            <input type="hidden" name="resource" value={query.resource} />
            <label className="mt-6 flex flex-col gap-1 text-sm">
              Password
              <input
                name="password"
                type="password"
                required
                autoFocus
                autoComplete="current-password"
                className="rounded-lg border border-line bg-card px-3 py-2 text-ink"
              />
            </label>
            <button type="submit" className="mt-4 w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover">
              Connect
            </button>
          </>
        ) : null}
        {error ? <p className="mt-3 text-sm text-accent-warm">{error}</p> : null}
      </form>
    </main>
  );
}

function readQuery(params: Record<string, string | string[] | undefined>): OauthQuery {
  return {
    responseType: one(params.response_type),
    clientId: one(params.client_id),
    redirectUri: one(params.redirect_uri),
    codeChallenge: one(params.code_challenge),
    codeChallengeMethod: one(params.code_challenge_method),
    state: one(params.state),
    resource: one(params.resource),
  };
}

function one(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}
