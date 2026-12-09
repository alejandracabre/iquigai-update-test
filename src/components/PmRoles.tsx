"use client";

import { useEffect, useRef, useState } from "react";
import { quoteMatch, scorePosting } from "@/app/actions/match";
import { checkPmRoles, createRoleCard, loadPmRoles, readPmRoles, setRolePicked } from "@/app/actions/roles";
import { postJson } from "@/lib/client-fetch";
import { AiAction } from "@/components/AiAction";
import { AiCostDialog } from "@/components/AiCostDialog";
import { handoffPrompt } from "@/lib/ai-handoff";
import { ScoreBadge } from "@/components/ScoreBadge";
import { ElfWait } from "@/components/ElfWait";
import { formatDisplayDate } from "@/lib/dates";
import { formatUsd } from "@/lib/ai-prices";
import { linkedInJobsHref } from "@/lib/job-boards";
import type { AiQuote } from "@/lib/ai-prices";

export type PmRolePatch = {
  openPmRoles: number | null;
  openRoles: string | null;
  openRolesUrl: string | null;
  careersUrl: string | null;
  jobBoard: string | null;
  jobBoardGuessed: boolean;
  jobBoardPath: string | null;
  rolesCheckedAt: string;
};

type Posting = {
  id: string;
  title: string;
  location: string | null;
  remote: string | null;
  url: string;
  postedAt: string | null;
  score: number | null;
  reasons: string[];
  missing: string[];
  cost: number | null;
  picked: boolean;
};

export function PmRoles({
  recordId,
  company,
  openPmRoles,
  openRolesUrl,
  careersUrl,
  jobBoardGuessed,
  rolesCheckedAt,
  boardUrl = "",
  path = null,
  reloadKey = 0,
  onChecked,
  onRoles,
  onScored,
}: {
  recordId: string;
  company: string;
  openPmRoles: number | null;
  openRolesUrl: string | null;
  careersUrl: string | null;
  jobBoardGuessed: boolean;
  rolesCheckedAt: string | null;
  boardUrl?: string;
  path?: string | null;
  reloadKey?: number;
  onChecked: (patch: PmRolePatch) => void;
  onRoles?: (roles: Posting[]) => void;
  onScored?: (score: number | null) => void;
}) {
  const [roles, setRoles] = useState<Posting[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [quote, setQuote] = useState<AiQuote | null>(null);
  const [scoreQuote, setScoreQuote] = useState<AiQuote | null>(null);
  const [scoreIds, setScoreIds] = useState<string[]>([]);
  const [followed, setFollowed] = useState(path);
  const [followedPath, setFollowedPath] = useState(path);
  if (path !== followedPath) {
    setFollowedPath(path);
    setFollowed(path);
  }
  const onRolesRef = useRef(onRoles);
  const onScoredRef = useRef(onScored);
  onRolesRef.current = onRoles;
  onScoredRef.current = onScored;
  const [wait, setWait] = useState<"running" | "done" | "error" | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const page = careersUrl || openRolesUrl;

  useEffect(() => {
    let live = true;
    void loadPmRoles(recordId).then((rows) => {
      if (!live) return;
      setRoles(rows);
      onRolesRef.current?.(rows);
    }).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [recordId, rolesCheckedAt, reloadKey]);

  async function check() {
    setPending(true);
    setError(null);
    setNotice(null);
    setWait("running");
    setSummary(null);
    try {
      const result = await postJson<Awaited<ReturnType<typeof checkPmRoles>>>("/crm/api/roles/check", { recordId, boardUrl });
      if (result.needsWebsite) {
        setError(result.message);
        setWait(null);
        return;
      }
      if (result.needsReading && result.quote) {
        setWait(null);
        setQuote(result.quote);
        return;
      }
      if (result.patch) {
        onChecked(result.patch);
        const rows = await loadPmRoles(recordId);
        setRoles(rows);
        onRolesRef.current?.(rows);
        const count = result.patch.openPmRoles;
        setFollowed(result.patch.jobBoardPath);
        setSummary(resultLine(result.patch.jobBoardPath, count));
        setWait("done");
        try {
          await offerScores(result.pendingScoreIds ?? []);
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : "Couldn't score that role.");
        }
      } else setWait(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't check roles.");
      setWait("error");
    } finally {
      setPending(false);
    }
  }

  async function readPage() {
    setPending(true);
    setError(null);
    setQuote(null);
    setWait("running");
    try {
      const result = await postJson<Awaited<ReturnType<typeof readPmRoles>>>("/crm/api/roles/check", { recordId, read: true });
      onChecked(result.patch);
      const rows = await loadPmRoles(recordId);
      setRoles(rows);
      onRolesRef.current?.(rows);
      const count = result.patch.openPmRoles ?? 0;
      setFollowed(result.patch.jobBoardPath);
      setSummary(`${resultLine(result.patch.jobBoardPath, count)} · ${formatUsd(result.cost)}`);
      setWait("done");
      try {
        await offerScores(result.pendingScoreIds ?? []);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Couldn't score that role.");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't read that page.");
      setWait("error");
    } finally {
      setPending(false);
    }
  }

  async function offerScores(ids: string[]) {
    if (!ids.length) return;
    if (ids.length === 1) {
      await runScores(ids);
      return;
    }
    setScoreIds(ids);
    setScoreQuote(await quoteMatch(ids.length));
  }

  async function runScores(ids: string[]) {
    setScoreQuote(null);
    setError(null);
    let rate: number | null = null;
    try {
      for (const postingId of ids) {
        const result = await postJson<Awaited<ReturnType<typeof scorePosting>>>("/crm/api/match", { recordId, postingId, force: false });
        if (result.error) throw new Error(result.error);
        rate = result.matchRate;
      }
      const rows = await loadPmRoles(recordId);
      setRoles(rows);
      onRolesRef.current?.(rows);
      onScoredRef.current?.(rate);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't score that role.");
    }
  }

  async function togglePicked(id: string, picked: boolean) {
    setRoles((current) => current.map((role) => (role.id === id ? { ...role, picked } : role)));
    try {
      await setRolePicked(id, picked);
    } catch (caught) {
      setRoles((current) => current.map((role) => (role.id === id ? { ...role, picked: !picked } : role)));
      setError(caught instanceof Error ? caught.message : "Couldn't update that role.");
    }
  }

  async function createCard(url: string) {
    setError(null);
    setNotice(null);
    try {
      const result = await createRoleCard(recordId, url);
      setNotice(result.created ? "Card created for this role." : "A card for this role is already here.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't create that card.");
    }
  }

  const checked = rolesCheckedAt ? formatDisplayDate(new Date(rolesCheckedAt)) : null;
  const missing = rolesCheckedAt != null && openPmRoles == null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm">
          {followed ? <span>{resultLine(followed, openPmRoles)}</span> : openPmRoles != null ? `${openPmRoles} open PM ${openPmRoles === 1 ? "role" : "roles"}` : "Open PM roles"}
          {checked ? <span className="text-ink-muted"> · checked {checked}</span> : null}
          {jobBoardGuessed ? <span className="text-ink-muted"> · guessed</span> : null}
        </p>
        <AiAction prompt={handoffPrompt("roles", { recordId, company })}>
          <button type="button" className="cursor-pointer text-sm text-accent" disabled={pending} onClick={() => void check()}>
            {pending ? "Checking..." : "Check roles"}
          </button>
        </AiAction>
      </div>
      {roles.map((role) => (
        <div key={role.id} className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="inline-flex items-baseline gap-1">
            <input
              type="checkbox"
              className="size-3.5"
              aria-label={`Consider ${role.title}`}
              checked={role.picked}
              onChange={(event) => void togglePicked(role.id, event.target.checked)}
            />
            <a href={role.url} target="_blank" rel="noopener noreferrer" className="text-accent">
              {role.title}
            </a>
            {role.score != null ? <ScoreBadge score={role.score} reasons={role.reasons} missing={role.missing} cost={role.cost} /> : null}
          </span>
          <button type="button" className="cursor-pointer text-xs text-ink-muted" onClick={() => void createCard(role.url)}>
            Create card for this role
          </button>
        </div>
      ))}
      {missing ? (
        <div className="flex flex-col gap-1 text-sm text-ink-muted">
          <p>No public job board found.</p>
          {page ? (
            <a href={page} target="_blank" rel="noopener noreferrer" className="text-accent">
              Careers page
            </a>
          ) : null}
          <a href={linkedInJobsHref(company)} target="_blank" rel="noopener noreferrer" className="text-accent">
            LinkedIn jobs
          </a>
        </div>
      ) : null}
      {notice ? <p className="text-sm text-ink-muted">{notice}</p> : null}
      {error ? <p className="text-sm text-accent-warm">{error}</p> : null}
      {quote ? <AiCostDialog quote={quote} pending={pending} onAccept={() => void readPage()} onCancel={() => setQuote(null)} /> : null}
      {scoreQuote ? <AiCostDialog quote={scoreQuote} pending={pending} onAccept={() => void runScores(scoreIds)} onCancel={() => setScoreQuote(null)} /> : null}
      {wait ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-lg border border-line bg-card p-4 shadow-paper">
            <ElfWait task="roles" status={wait} progress="1 of 1 · batch 1 of 1 · $0.00 so far" summary={summary} error={error} />
            {wait !== "running" ? (
              <button type="button" className="mt-3 rounded-lg border border-line px-3 py-1.5 text-sm" onClick={() => setWait(null)}>
                Close
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function resultLine(path: string | null, count: number | null): string {
  const roles = count == null ? "" : ` · ${count} PM ${count === 1 ? "role" : "roles"}`;
  return `${path || "Open PM roles"}${roles}`;
}
