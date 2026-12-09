"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { getAiQuote } from "@/app/actions/ai-spend";
import { AiCostDialog } from "@/components/AiCostDialog";
import { ElfWait } from "@/components/ElfWait";
import { ConnectionTest, connectionButtonClass } from "@/components/ConnectionTest";
import { formatUsd, type AiQuote } from "@/lib/ai-prices";
import { connectionRow, type StoredAttempts, type Tone } from "@/lib/connection-status";

import { removeGoogleClient, testGoogleClient } from "@/app/actions/google";
import { GoogleSetup } from "@/components/GoogleSetup";
import { GOOGLE_RECONNECT_ERROR } from "@/lib/google-client-rules";
import { errorText } from "@/lib/error-text";

export type Permission = { label: string; granted: boolean; group: "mail" | "calendar" };

const NOTICES: Record<string, string> = {
  connected: "Google is connected.",
  synced: "Calendar sync finished.",
  mail: "Mail sync finished.",
  aicost: "Mail sync needs a cost confirmation. Click Sync and accept the estimate.",
  aiblock: "Mail sync did not run. It would go over the monthly AI limit.",
  mailblock: "Mail sync did not run. Local work has to use the Neon dev branch.",
  disconnected: "Google is disconnected.",
  denied: "Google access was cancelled.",
  state: "That connection attempt expired. Try again.",
  config: "Google is not configured yet.",
  exchange: "Google did not finish the connection.",
  refresh: "Google did not grant offline access. Try again.",
  host: "This address can't connect Google.",
};

export function GoogleConnection({
  configured,
  connected,
  email,
  notice,
  items = null,
  cost = null,
  permissions,
  googleAttempts,
  mail,
  calendar,
  redirectUri,
  clientSource,
}: {
  redirectUri: string;
  clientSource: "env" | "settings" | null;
  configured: boolean;
  connected: boolean;
  email: string | null;
  notice: string | null;
  items?: string | null;
  cost?: string | null;
  permissions: Permission[];
  googleAttempts: StoredAttempts;
  mail: { at: string | null; checked: string | null; read: number | null; created: number | null; attempts: StoredAttempts };
  calendar: { at: string | null; checked: string | null; added: number | null; attempts: StoredAttempts };
}) {
  const [live, setLive] = useState<Partial<Record<"google" | "mail" | "calendar", { at: number; error: string | null }>>>({});
  const mailMissing = permissions.some((item) => item.group === "mail" && !item.granted);
  const calendarMissing = permissions.some((item) => item.group === "calendar" && !item.granted);
  const googleStatus = connectionRow({
    connected,
    configured,
    offline: "bad",
    missingPermission: permissions.some((item) => !item.granted),
    idle: permissions.every((item) => item.granted) ? "ok" : "warn",
    attempts: withLive(googleAttempts, live.google),
  });
  const mailStatus = connectionRow({
    connected,
    configured: true,
    offline: "warn",
    missingPermission: mailMissing,
    idle: "warn",
    attempts: withLive(mail.attempts, live.mail),
  });
  const calendarStatus = connectionRow({
    connected,
    configured: true,
    offline: "warn",
    missingPermission: calendarMissing,
    idle: "warn",
    attempts: withLive(calendar.attempts, live.calendar),
  });
  const message = notice === "calendar" ? calendarStatus.error : noticeText(notice, items, cost);
  const reconnect = (live.google?.error ?? googleAttempts.checkError) === GOOGLE_RECONNECT_ERROR;
  function report(kind: "google" | "mail" | "calendar", result: { ok: boolean; detail: string }) {
    setLive((current) => ({ ...current, [kind]: { at: Date.now(), error: result.ok ? null : result.detail } }));
  }
  if (!configured) {
    return (
      <div>
        {message && notice !== "config" ? <p className="border-b border-line px-3 py-2 text-[13px] text-ink-muted">{message}</p> : null}
        <div className="border-b border-line">
          <div className="flex items-center gap-2 px-3 pt-2">
            <span className="size-2 shrink-0 rounded-full bg-line" aria-hidden="true" />
            <span className="text-sm font-medium">Google</span>
            <span className="text-[13px] text-ink-muted">Optional</span>
          </div>
          <GoogleSetup redirectUri={redirectUri} />
        </div>
        {["Mail", "Calendar"].map((name) => (
          <div key={name} className="flex items-center gap-2 border-b border-line px-3 last:border-b-0" style={{ height: 40 }}>
            <span className="size-2 shrink-0 rounded-full bg-line" aria-hidden="true" />
            <span className="text-sm font-medium">{name}</span>
            <span className="text-[13px] text-ink-muted">Needs Google</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div>
      {message ? <p className="border-b border-line px-3 py-2 text-[13px] text-ink-muted">{message}</p> : null}
      <ConnectionRow
        name="Google"
        summary={email || (connected ? "Connected" : "Not connected")}
        tone={googleStatus.tone}
        error={googleStatus.error || (!configured ? "Add the Google client id and secret before connecting." : null)}
        detail={<PermissionDetail permissions={permissions} />}
        actions={
          <>
            <ConnectionTest kind="google" onResult={(result) => report("google", result)} />
            {connected && reconnect ? (
              <Link href="/api/google/start" className={`${connectionButtonClass} font-semibold`} style={{ height: 28 }}>
                Reconnect Google
              </Link>
            ) : null}
            {connected ? (
              <form action="/crm/api/google/disconnect" method="post">
                <button type="submit" className={connectionButtonClass} style={{ height: 28 }}>
                  Disconnect
                </button>
              </form>
            ) : configured ? (
              <Link href="/api/google/start" className={connectionButtonClass} style={{ height: 28 }}>
                Connect
              </Link>
            ) : null}
          </>
        }
      />
      {clientSource === "settings" ? <SavedClient onResult={(result) => report("google", result)} /> : null}
      <ConnectionRow
        name="Mail"
        summary={activitySummary(mailStatus, mail.at, mail.checked, mail.read, mail.created, "suggestion")}
        tone={mailStatus.tone}
        error={mailStatus.error}
        detail={<PermissionDetail permissions={permissions.filter((item) => item.group === "mail")} />}
        actions={
          <>
            <ConnectionTest kind="mail" onResult={(result) => report("mail", result)} />
            {connected ? <MailSync onProblem={(detail) => report("mail", { ok: false, detail })} /> : null}
            <Link href="/inbox" className={connectionButtonClass} style={{ height: 28 }}>
              Inbox →
            </Link>
          </>
        }
      />
      <ConnectionRow
        name="Calendar"
        summary={activitySummary(calendarStatus, calendar.at, calendar.checked, calendar.added, null, "event")}
        tone={calendarStatus.tone}
        error={calendarStatus.error}
        detail={<PermissionDetail permissions={permissions.filter((item) => item.group === "calendar")} />}
        actions={
          <>
            <ConnectionTest kind="calendar" onResult={(result) => report("calendar", result)} />
            {connected ? (
              <form action="/crm/api/google/calendar-sync" method="post">
                <button type="submit" className={connectionButtonClass} style={{ height: 28 }}>
                  Sync
                </button>
              </form>
            ) : null}
          </>
        }
      />
    </div>
  );
}

function ConnectionRow({
  name,
  summary,
  tone,
  error,
  detail,
  actions,
}: {
  name: string;
  summary: string;
  tone: Tone;
  error: string | null;
  detail: ReactNode;
  actions: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-line last:border-b-0">
      <div className="flex h-10 items-center gap-2 px-3" style={{ height: 40 }}>
        <button type="button" className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
          <Dot tone={tone} />
          <span className="shrink-0 text-sm font-medium">{name}</span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-ink-muted">{summary}</span>
        </button>
        <div className="flex shrink-0 items-center gap-1">{actions}</div>
      </div>
      {error ? <p className="px-3 pb-2 pl-8 text-[13px] break-words text-[#b33a3a]">{error}</p> : null}
      {open ? <div className="px-3 pb-2 pl-8 text-[13px] text-ink-muted">{detail}</div> : null}
    </div>
  );
}

function PermissionDetail({ permissions }: { permissions: Permission[] }) {
  const granted = permissions.filter((item) => item.granted).map((item) => item.label);
  const missing = permissions.filter((item) => !item.granted).map((item) => item.label);
  return (
    <div className="flex flex-col gap-1">
      {granted.length ? <p>Granted: {granted.join(", ")}</p> : null}
      {missing.length ? (
        <p className="flex flex-wrap items-center gap-2">
          <span>Missing: {missing.join(", ")}</span>
          <Link href="/api/google/start" className={connectionButtonClass} style={{ height: 28 }}>
            Reconnect
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function Dot({ tone }: { tone: Tone }) {
  const color = tone === "ok" ? "bg-[#2f7d4a]" : tone === "warn" ? "bg-[#c48a12]" : "bg-[#b33a3a]";
  return <span className={`size-2 shrink-0 rounded-full ${color}`} aria-hidden="true" />;
}

function withLive(attempts: StoredAttempts, live: { at: number; error: string | null } | undefined): StoredAttempts {
  if (!live) return attempts;
  return { ...attempts, checkAt: live.at, checkError: live.error };
}

function activitySummary(
  status: { error: string | null; source: string },
  synced: string | null,
  checked: string | null,
  primary: number | null,
  secondary: number | null,
  noun: "suggestion" | "event",
): string {
  if (status.error) return status.source === "check" ? "Check failed" : "Sync failed";
  if (status.source === "sync" && synced) {
    const parts = [`Last sync ${synced}`];
    if (noun === "suggestion") {
      if (primary != null) parts.push(`${primary} read`);
      if (secondary != null) parts.push(`${secondary} suggestion${secondary === 1 ? "" : "s"}`);
    } else if (primary != null) parts.push(`${primary} event${primary === 1 ? "" : "s"}`);
    return parts.join(" · ");
  }
  if (status.source === "check") return checked ? `Checked ${checked}` : "Check passed";
  return "Not synced yet";
}

function noticeText(notice: string | null, items: string | null, cost: string | null): string | null {
  if (!notice) return null;
  const amount = Number(cost);
  if (notice === "mail" && items && Number.isFinite(amount)) return `Done: ${items} emails, ${formatUsd(amount)}`;
  return NOTICES[notice] ?? null;
}

function MailSync({ onProblem }: { onProblem: (detail: string) => void }) {
  const [quote, setQuote] = useState<AiQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState<"running" | "done" | "error" | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [count, setCount] = useState(0);

  async function onSync() {
    setError(null);
    setBusy(true);
    try {
      const response = await fetch("/crm/api/google/gmail-count", { method: "POST" });
      const body = (await response.json()) as { count?: number; error?: string };
      if (!response.ok || typeof body.count !== "number") throw new Error(body.error || "Could not count mail");
      const next = await getAiQuote("gmail", body.count);
      setCount(body.count);
      if (body.count > 50 || next.blocked) {
        setQuote(next);
        setBusy(false);
        return;
      }
      await sync(false);
    } catch (caught) {
      const detail = errorText(caught, "Could not start mail sync");
      setError(detail);
      onProblem(detail);
      setBusy(false);
    }
  }

  async function sync(accepted: boolean) {
    setQuote(null);
    setWait("running");
    setBusy(true);
    try {
      const response = await fetch("/crm/api/google/gmail-sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accepted }),
      });
      const body = (await response.json()) as { items?: number; cost?: number; error?: string };
      if (!response.ok) throw new Error(body.error || "Mail sync did not finish. Try again.");
      const items = body.items ?? count;
      setSummary(`Done: ${items} ${items === 1 ? "email" : "emails"}, ${formatUsd(body.cost ?? 0)}`);
      setWait("done");
    } catch (caught) {
      const detail = errorText(caught, "Mail sync did not finish. Try again.");
      setError(detail);
      onProblem(detail);
      setWait("error");
    } finally {
      setBusy(false);
    }
  }

  function accept() {
    void sync(true);
  }

  return (
    <>
      <button type="button" className={connectionButtonClass} style={{ height: 28 }} disabled={busy} onClick={() => void onSync()}>
        {busy ? "..." : "Sync"}
      </button>
      {quote ? <AiCostDialog quote={quote} onAccept={accept} onCancel={() => setQuote(null)} /> : null}
      {wait ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-lg border border-line bg-card p-4 shadow-paper">
            <ElfWait
              task="gmail"
              status={wait}
              progress={`0 of ${count} · batch 1 of 1 · $0.00 so far`}
              summary={summary}
              error={error}
            />
            {wait !== "running" ? (
              <button type="button" className="mt-3 rounded-lg border border-line px-3 py-1.5 text-sm" onClick={() => window.location.reload()}>
                Close
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

function SavedClient({ onResult }: { onResult: (result: { ok: boolean; detail: string }) => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; detail: string } | null>(null);
  async function test() {
    setBusy(true);
    const next = await testGoogleClient();
    setResult(next);
    if (!next.ok) onResult(next);
    setBusy(false);
  }
  return (
    <div className="border-b border-line px-3 py-2 pl-8 text-[13px] text-ink-muted">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1">Google Cloud client saved in Settings.</span>
        <button type="button" className={connectionButtonClass} style={{ height: 28 }} disabled={busy} onClick={() => void test()}>
          {busy ? "..." : "Test connection"}
        </button>
        <form action={removeGoogleClient}>
          <button type="submit" className={connectionButtonClass} style={{ height: 28 }}>
            Remove
          </button>
        </form>
      </div>
      {result ? <p className={result.ok ? "pt-1 text-ink" : "pt-1 text-[#b33a3a]"}>{result.detail}</p> : null}
    </div>
  );
}
