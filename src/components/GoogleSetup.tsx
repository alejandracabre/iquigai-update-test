"use client";

import { useActionState, useState } from "react";
import { saveGoogleClient, type GoogleClientState } from "@/app/actions/google";

export const GOOGLE_SETUP_DOC = "https://github.com/alejandracabre/iquigai/blob/main/docs/google-setup.md";

const CONSOLE = {
  project: "https://console.cloud.google.com/projectcreate",
  gmail: "https://console.cloud.google.com/apis/library/gmail.googleapis.com",
  calendar: "https://console.cloud.google.com/apis/library/calendar-json.googleapis.com",
  branding: "https://console.cloud.google.com/auth/branding",
  audience: "https://console.cloud.google.com/auth/audience",
  client: "https://console.cloud.google.com/auth/clients/create",
};

function External({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-accent hover:underline">
      {children}
    </a>
  );
}

export function GoogleSetup({ redirectUri }: { redirectUri: string }) {
  const [state, action, pending] = useActionState<GoogleClientState, FormData>(saveGoogleClient, null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 px-3 py-3 text-sm">
      <div className="flex flex-col gap-1">
        <p className="font-semibold">
          Recommended: use your AI app&apos;s Gmail and Calendar connectors
        </p>
        <p className="text-ink-muted">
          Your AI reads your CRM through Iquigai and drafts in Gmail with its own connector. No setup here.
        </p>
        <p className="text-ink-muted">
          In Claude: open Settings, then Connectors. Turn on Gmail and Google Calendar and sign in with Google. Then ask Claude, for example, &quot;Draft a
          follow-up in Gmail for my next due card.&quot;
        </p>
      </div>

      <details className="rounded-lg border border-line px-3 py-2">
        <summary className="cursor-pointer font-semibold">Advanced: connect Google to the CRM itself</summary>
        <div className="mt-2 flex flex-col gap-3">
          <p className="text-ink-muted">
            The CRM then reads mail into the Inbox, saves Gmail drafts and adds calendar events by itself. It takes about 10 minutes in Google Cloud, once.
          </p>
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            <li>
              <External href={CONSOLE.project}>Create a Google Cloud project</External>. Any name works, for example &quot;My CRM&quot;.
            </li>
            <li>
              In that project, <External href={CONSOLE.gmail}>enable the Gmail API</External> and{" "}
              <External href={CONSOLE.calendar}>enable the Google Calendar API</External>.
            </li>
            <li>
              Set up the <External href={CONSOLE.branding}>consent screen</External>: an app name and your email. Under{" "}
              <External href={CONSOLE.audience}>Audience</External>, pick <span className="font-semibold">Personal</span> if Google offers it. Only your own
              account can sign in, and Google does not log you out every week. Otherwise pick External, keep it in Testing, and add yourself as a test user.
              In Testing, Google ends the sign-in after 7 days and you click Reconnect Google.
            </li>
            <li>
              <External href={CONSOLE.client}>Create an OAuth client</External> of type <span className="font-semibold">Web application</span>. Under
              Authorized redirect URIs, add this address:
              {redirectUri ? (
                <span className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <span className="min-w-0 flex-1 break-all rounded-lg bg-divider px-3 py-2 font-semibold">{redirectUri}</span>
                  <button
                    type="button"
                    onClick={copy}
                    className="cursor-pointer self-start rounded-lg border border-line px-3 py-2 font-semibold text-accent sm:self-auto"
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </span>
              ) : (
                <span className="mt-1 block rounded-lg bg-divider px-3 py-2">
                  No public address found. Set CRM_PUBLIC_URL in your Vercel project, redeploy, then come back here.
                </span>
              )}
            </li>
            <li>Google shows a Client ID and a Client secret. Paste both here and save.</li>
          </ol>
          <form action={action} className="flex flex-col gap-2">
            <label className="flex flex-col gap-1">
              Client ID
              <input
                name="clientId"
                key={state?.clientId ?? ""}
                defaultValue={state?.clientId ?? ""}
                required
                autoComplete="off"
                spellCheck={false}
                placeholder="1234567890-abc.apps.googleusercontent.com"
                className="rounded-lg border border-line bg-card px-3 py-2 text-ink"
              />
            </label>
            <label className="flex flex-col gap-1">
              Client secret
              <input
                name="clientSecret"
                type="password"
                required
                autoComplete="off"
                spellCheck={false}
                className="rounded-lg border border-line bg-card px-3 py-2 text-ink"
              />
            </label>
            <button
              type="submit"
              disabled={pending}
              className="self-start rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
            >
              {pending ? "Checking with Google..." : "Test and save"}
            </button>
          </form>
          {state ? <p className={state.ok ? "text-ink" : "text-accent-warm"}>{state.message}</p> : null}
          <p className="text-ink-muted">
            The secret is stored encrypted with your APP_SECRET. If GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set in your host, those win. More detail
            in the <External href={GOOGLE_SETUP_DOC}>setup guide</External>.
          </p>
        </div>
      </details>
    </div>
  );
}
