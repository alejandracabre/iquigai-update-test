"use client";

import { useActionState, useState } from "react";
import { allowConnectionWrites, createBearerToken, revokeMcpConnection, setMcpToolMode, undoMcpActivity } from "@/app/actions/mcp";

type Connection = {
  id: string;
  name: string;
  access: "read" | "write";
  tools: { name: string; label: string; mode: "allow" | "ask" }[];
  lastUsed: string | null;
  expires: string;
  revoked: boolean;
};

export function McpConnections({
  connections,
  connectorUrl,
  activity,
}: {
  connections: Connection[];
  connectorUrl: string;
  activity: { id: string; summary: string; when: string; undone: boolean }[];
}) {
  const [state, action, pending] = useActionState(createBearerToken, null);
  const [copied, setCopied] = useState(false);
  const readOnly = connections.filter((connection) => !connection.revoked && connection.access === "read");

  async function copy() {
    try {
      await navigator.clipboard.writeText(connectorUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 p-3">
      <h3 className="text-sm font-semibold">Connect your AI</h3>
      {connectorUrl ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1 break-all rounded-lg bg-divider px-3 py-2 text-sm font-semibold">{connectorUrl}</span>
          <button
            type="button"
            onClick={copy}
            className="cursor-pointer self-start rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover sm:self-auto"
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      ) : (
        <p className="rounded-lg bg-divider px-3 py-2 text-sm">
          No public address found, so there is no connector link yet. In your Vercel project, set CRM_PUBLIC_URL to your address with /crm at the end (for
          example https://your-domain.com/crm), then redeploy.
        </p>
      )}
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
        <li>
          <span className="font-semibold">Claude:</span> open Settings, then Connectors, then Add custom connector. Paste the link and log in with your CRM
          password. This works on the Free plan, which allows one custom connector.
        </li>
        <li>
          <span className="font-semibold">ChatGPT (web):</span> open chatgpt.com/plugins, choose +, then Add custom MCP server. Paste the link, choose OAuth,
          and log in with your CRM password.
        </li>
      </ol>
      <div className="flex flex-col gap-1 text-sm">
        <div>
          Your AI starts read only.{" "}
          {readOnly.length === 1 ? (
            <form action={allowConnectionWrites} className="inline">
              <input type="hidden" name="id" value={readOnly[0].id} />
              <input type="hidden" name="access" value="write" />
              <button type="submit" className="cursor-pointer font-semibold text-accent">
                Allow writes
              </button>
            </form>
          ) : (
            <span className="font-semibold">Allow writes</span>
          )}{" "}
          when you&apos;re ready.
        </div>
        <p className="text-ink-muted">
          Runs right away: logging a touch, the next step, scores, lead feedback, adding a contact, company research, saving a draft, and undo.
        </p>
        <p className="text-ink-muted">
          Asks first: creating or moving a card, adding a role, changing the journey, a Gmail draft, an interview, accepting a suggestion, and linking a person to a card.
        </p>
      </div>
      <h3 className="text-sm font-semibold">Connections</h3>
      {connections.length === 0 ? <p className="text-sm text-ink-muted">No connections yet.</p> : null}
      <ul className="flex flex-col gap-2">
        {connections.map((connection) => (
          <li key={connection.id} className="rounded-lg border border-line px-3 py-2 text-sm">
            <p className="font-semibold">{connection.name}</p>
            <p className="text-ink-muted">
              {connection.revoked ? "Revoked" : connection.access === "write" ? "Read and write" : "Read only"}
              {connection.lastUsed ? ` · Last used ${connection.lastUsed}` : ""}
              {connection.revoked ? "" : ` · Expires ${connection.expires}`}
            </p>
            {connection.revoked || connection.access !== "write" ? null : (
              <ul className="mt-2 flex flex-col gap-1">
                {connection.tools.map((tool) => (
                  <li key={tool.name} className="flex items-center justify-between gap-2">
                    <span>{tool.label}</span>
                    {tool.name === "undo_last_change" ? (
                      <span className="text-sm font-semibold text-ink-muted">Allowed</span>
                    ) : (
                      <form action={setMcpToolMode}>
                        <input type="hidden" name="id" value={connection.id} />
                        <input type="hidden" name="tool" value={tool.name} />
                        <input type="hidden" name="mode" value={tool.mode === "allow" ? "ask" : "allow"} />
                        <button type="submit" className="cursor-pointer text-sm font-semibold text-accent">
                          {tool.mode === "allow" ? "Allowed" : "Asks first"}
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {connection.revoked ? null : (
              <div className="mt-2 flex gap-2">
                <form action={allowConnectionWrites}>
                  <input type="hidden" name="id" value={connection.id} />
                  <input type="hidden" name="access" value={connection.access === "write" ? "read" : "write"} />
                  <button type="submit" className="cursor-pointer text-sm font-semibold text-accent">
                    {connection.access === "write" ? "Make read only" : "Allow writes"}
                  </button>
                </form>
                <form action={revokeMcpConnection}>
                  <input type="hidden" name="id" value={connection.id} />
                  <button type="submit" className="cursor-pointer text-sm font-semibold text-accent-warm">
                    Revoke
                  </button>
                </form>
              </div>
            )}
          </li>
        ))}
      </ul>
      <h3 className="text-sm font-semibold">Activity</h3>
      {activity.length === 0 ? <p className="text-sm text-ink-muted">No changes from a connection yet.</p> : null}
      <ul className="flex flex-col gap-2">
        {activity.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              {item.summary}
              <span className="text-ink-muted"> · {item.when}</span>
            </span>
            {item.undone ? (
              <span className="text-ink-muted">Undone</span>
            ) : (
              <form action={undoMcpActivity}>
                <input type="hidden" name="id" value={item.id} />
                <button type="submit" className="cursor-pointer text-sm font-semibold text-accent">
                  Undo
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      <details className="rounded-lg border border-line px-3 py-2 text-sm">
        <summary className="cursor-pointer font-semibold">Advanced: Claude Code, Cursor and other apps</summary>
        <div className="mt-2 flex flex-col gap-3">
          <p className="text-ink-muted">
            Chat apps start as Read only. After you allow writes, a touch, the next step, lead feedback, the match score, a contact, company research, a saved draft, a lead score, and undo run immediately. Creating a card, adding a role, moving a card, changing the journey, a Gmail draft, an interview, accepting a suggestion, and linking a person to a card ask first. Undo never asks. You can change each one on a connection below.
          </p>
          <p className="text-ink-muted">
            Apps that do not support OAuth can use a bearer token. Give it a name, then paste the token into the app with the connector link above.
          </p>
          <form action={action} className="flex flex-col gap-2 sm:flex-row">
            <label className="flex flex-1 flex-col gap-1 text-sm">
              Name
              <input name="name" required placeholder="Claude Code" className="rounded-lg border border-line bg-card px-3 py-2 text-ink" />
            </label>
            <button
              type="submit"
              disabled={pending}
              className="self-end rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
            >
              New bearer token
            </button>
          </form>
          {state?.error ? <p className="text-sm text-accent-warm">{state.error}</p> : null}
          {state?.token ? (
            <p className="rounded-lg bg-divider px-3 py-2 text-sm">
              Copy this token now. It is shown once and lasts 90 days.
              <span className="mt-1 block break-all font-semibold">{state.token}</span>
            </p>
          ) : null}
        </div>
      </details>
    </div>
  );
}
