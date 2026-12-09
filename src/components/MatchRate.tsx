"use client";

import { useEffect, useRef, useState } from "react";
import { loadMatch, pendingMatches, quoteMatch, saveJobText, saveMatchOverride, scorePosting } from "@/app/actions/match";
import { postJson } from "@/lib/client-fetch";
import { AiAction } from "@/components/AiAction";
import { AiCostDialog } from "@/components/AiCostDialog";
import { handoffPrompt } from "@/lib/ai-handoff";
import { crmBrand } from "@/lib/config";
import { formatDisplayDate } from "@/lib/dates";
import { matchWord } from "@/lib/drawer-sections";
import { matchHandoff, matchState } from "@/lib/match";
import { ElfWait } from "@/components/ElfWait";
import { formatUsd, type AiQuote } from "@/lib/ai-prices";
import { errorText } from "@/lib/error-text";

export function MatchRate({
  recordId,
  cardName,
  autoRun = false,
  onScored,
}: {
  recordId: string;
  cardName: string;
  // True right after a job description was saved: match it on its own.
  autoRun?: boolean;
  onScored: (score: number | null) => void;
}) {
  const hasKey = crmBrand().hasAiKey;
  const [running, setRunning] = useState(false);
  const autoDone = useRef(false);
  const [view, setView] = useState<Awaited<ReturnType<typeof loadMatch>> | null>(null);
  const [draft, setDraft] = useState("");
  const [override, setOverride] = useState(false);
  const [number, setNumber] = useState("");
  const [quote, setQuote] = useState<AiQuote | null>(null);
  const [wait, setWait] = useState<"running" | "done" | "error" | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queue = useRef<{ recordId: string; postingId: string }[]>([]);

  useEffect(() => {
    let live = true;
    void loadMatch(recordId).then((next) => {
      if (!live) return;
      setView(next);
      setDraft(next.jobText);
      setNumber(next.score?.toString() ?? "");
    }).catch((caught) => {
      if (live) setError(errorText(caught, "Couldn't load the match."));
    });
    return () => {
      live = false;
    };
  }, [recordId]);

  useEffect(() => {
    if (!view || !autoRun || !hasKey || autoDone.current || running) return;
    const state = matchState(view);
    if (state !== "ready" && !(state === "scored" && view.stale && !view.override)) return;
    autoDone.current = true;
    void ask();
    // ask only reads state that is current on this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, autoRun, hasKey, running]);

  async function saveText() {
    setError(null);
    try {
      await saveJobText(recordId, draft);
      setView(await loadMatch(recordId));
    } catch (caught) {
      setError(errorText(caught, "Couldn't save that description."));
    }
  }

  async function ask() {
    setError(null);
    try {
      const pending = await pendingMatches([recordId], true);
      if (!pending.length) {
        setError("No role passed the first pass.");
        return;
      }
      queue.current = pending;
      if (pending.length === 1) {
        await score(pending);
        return;
      }
      setQuote(await quoteMatch(pending.length));
    } catch (caught) {
      setError(errorText(caught, "Couldn't check the cost."));
    }
  }

  async function score(items = queue.current) {
    setQuote(null);
    const batch = items.length > 1;
    setRunning(true);
    if (batch) {
      setWait("running");
      setSummary(null);
    }
    let cost = 0;
    let scored = 0;
    let rate: number | null = null;
    try {
      for (const item of items) {
        const result = await postJson<Awaited<ReturnType<typeof scorePosting>>>("/crm/api/match", {
          recordId: item.recordId,
          postingId: item.postingId,
          force: true,
        });
        if (result.error) throw new Error(result.error);
        if (result.score == null) continue;
        cost += result.cost;
        scored += 1;
        rate = result.matchRate;
      }
      if (!scored) throw new Error("No role passed the first pass.");
      const next = await loadMatch(recordId);
      setView(next);
      setNumber(next.score?.toString() ?? "");
      onScored(rate);
      if (batch) {
        setSummary(`Done: ${scored} ${scored === 1 ? "match" : "matches"}, ${formatUsd(cost)}`);
        setWait("done");
      }
    } catch (caught) {
      setError(errorText(caught, "Couldn't score that role."));
      if (batch) setWait("error");
    } finally {
      setRunning(false);
    }
  }

  async function keepOverride() {
    const score = number.trim() === "" ? null : Number(number);
    setError(null);
    try {
      const saved = await saveMatchOverride(recordId, score);
      setView(await loadMatch(recordId));
      onScored(saved.matchRate);
      setOverride(false);
    } catch (caught) {
      setError(errorText(caught, "Couldn't save that number."));
    }
  }

  if (!view) return <p className="text-sm text-ink-muted">Loading the match...</p>;
  const state = matchState(view);
  const runLabel = state === "scored" ? "Run again" : "Run match";

  return (
    <div className="flex flex-col gap-2 text-sm">
      {view.companyFit != null ? (
        <p className="text-ink-muted" title="Estimated from industry and stage, not from my CV.">
          Company fit (research estimate) · {view.companyFit}
        </p>
      ) : null}
      {state === "no_cv" ? <p className="text-ink-muted">Add your Master CV in Settings to match this role.</p> : null}
      {state === "no_jd" ? (
        <>
          <p className="text-ink-muted">No job description yet. Get it in Job description above and the match runs on its own.</p>
          <textarea
            aria-label="Job description"
            value={draft}
            rows={3}
            placeholder="Or paste the job description here"
            onChange={(event) => setDraft(event.target.value)}
            className="rounded-lg border border-line bg-card px-2 py-2"
          />
          {draft.trim() ? (
            <button type="button" className="self-start rounded-lg border border-line px-2 py-1 text-xs" onClick={() => void saveText().then(() => { autoDone.current = false; })}>
              Save description
            </button>
          ) : null}
        </>
      ) : null}
      {state === "scored" && view.score != null ? (
        <div className="flex flex-col gap-1">
          <p className="flex flex-wrap items-baseline gap-2">
            <span className="text-2xl font-semibold text-ink">{view.score}</span>
            <span className="text-ink">{matchWord(view.score)}</span>
            {view.override && !view.matchedAt ? <span className="text-xs text-ink-muted">set by hand</span> : null}
            {view.stale ? (
              <span className="rounded-full bg-[#C4841D]/15 px-2 py-0.5 text-xs font-semibold text-[#9a6512] dark:text-[#e0b062]" title="The Master CV or the job description changed since this match.">
                Out of date
              </span>
            ) : null}
          </p>
          {view.reasons.length || view.missing.length ? (
            <ul className="flex flex-col gap-0.5">
              {view.reasons.map((reason) => (
                <li key={`+${reason}`} className="text-ink">
                  <span className="mr-1 font-semibold text-good">+</span>
                  {reason}
                </li>
              ))}
              {view.missing.map((reason) => (
                <li key={`-${reason}`} className="text-ink">
                  <span className="mr-1 font-semibold text-accent-warm">-</span>
                  {reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {state === "ready" || state === "scored" ? (
        <div className="flex flex-wrap items-center gap-3">
          {running ? (
            <span className="text-ink-muted" role="status">
              Matching...
            </span>
          ) : view.hasCv && view.hasJd ? (
            hasKey ? (
              <button type="button" className="cursor-pointer font-semibold text-accent" onClick={() => void ask()}>
                {runLabel}
              </button>
            ) : (
              <CopyMatchPrompt prompt={matchHandoff({ id: recordId, name: cardName })} />
            )
          ) : null}
          {state === "scored" && view.matchedAt ? <span className="text-xs text-ink-muted">Matched {formatDisplayDate(new Date(view.matchedAt))}</span> : null}
        </div>
      ) : null}
      {override ? (
        <div className="flex gap-2">
          <input
            aria-label="Override match rate"
            inputMode="numeric"
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            className="w-20 rounded-lg border border-line bg-card px-2 py-1"
          />
          <button type="button" className="rounded-lg border border-line px-2 py-1 text-xs" onClick={() => void keepOverride()}>
            Save override
          </button>
        </div>
      ) : (
        <button type="button" className="self-start text-xs text-ink-muted" onClick={() => setOverride(true)}>
          Override
        </button>
      )}
      {error && wait !== "error" ? <p className="text-accent-warm">{error}</p> : null}
      {quote ? <AiCostDialog quote={quote} onAccept={() => void score()} onCancel={() => setQuote(null)} /> : null}
      {wait ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-lg border border-line bg-card p-4 shadow-paper">
            <ElfWait task="match" status={wait} progress="1 of 1 · batch 1 of 1 · $0.00 so far" summary={summary} error={error} />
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

function CopyMatchPrompt({ prompt }: { prompt: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="cursor-pointer font-semibold text-accent"
      title="Copies a prompt for Claude, ChatGPT, or Cursor with the CRM connected. Your Master CV is not in it."
      onClick={() => void navigator.clipboard.writeText(prompt).then(() => setCopied(true))}
    >
      {copied ? "Copied. Paste it in your AI" : "Match with your AI"}
    </button>
  );
}

export function MatchFlow({ ids }: { ids: string[] }) {
  const [quote, setQuote] = useState<AiQuote | null>(null);
  const [wait, setWait] = useState<"running" | "done" | "error" | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<{ company: string; score: number | null; error: string | null }[]>([]);
  const [progress, setProgress] = useState("");
  const stopRef = useRef(false);
  const queue = useRef<{ recordId: string; postingId: string; company: string }[]>([]);

  async function ask() {
    setError(null);
    try {
      const pending = await pendingMatches(ids, false);
      if (!pending.length) {
        setError("Nothing new to score.");
        return;
      }
      queue.current = pending;
      if (pending.length === 1) {
        await run(pending);
        return;
      }
      setQuote(await quoteMatch(pending.length));
    } catch (caught) {
      setError(errorText(caught, "Couldn't check the cost."));
    }
  }

  async function run(items = queue.current) {
    setQuote(null);
    stopRef.current = false;
    const quiet = items.length === 1;
    if (!quiet) {
      setWait("running");
      setRows([]);
    }
    let cost = 0;
    let scored = 0;
    const found: { company: string; score: number | null; error: string | null }[] = [];
    try {
      for (let index = 0; index < items.length; index += 1) {
        if (stopRef.current) break;
        const item = items[index];
        if (!item) continue;
        if (!quiet) setProgress(`${index} of ${items.length} · batch 1 of 1 · ${formatUsd(cost)} so far`);
        const result = await postJson<Awaited<ReturnType<typeof scorePosting>>>("/crm/api/match", {
          recordId: item.recordId,
          postingId: item.postingId,
          force: false,
        });
        if (result.score != null) {
          cost += result.cost;
          scored += 1;
        }
        found.push({ company: result.company, score: result.score, error: result.error });
        if (!quiet) {
          setRows([...found]);
          setProgress(`${index + 1} of ${items.length} · batch 1 of 1 · ${formatUsd(cost)} so far`);
        }
      }
      const failed = found.find((row) => row.error && row.score == null);
      if (quiet && failed) throw new Error(failed.error || "Couldn't score that role.");
      if (!quiet) {
        setSummary(`${stopRef.current ? "Stopped" : "Done"}: ${scored} ${scored === 1 ? "match" : "matches"}, ${formatUsd(cost)}`);
        setError(failed && scored === 0 ? failed.error : null);
        setWait(failed && scored === 0 ? "error" : "done");
      }
    } catch (caught) {
      setError(errorText(caught, "Couldn't score those cards."));
      if (!quiet) setWait("error");
    }
  }

  if (!ids.length) return null;
  return (
    <>
      <AiAction prompt={handoffPrompt("match", { ids })}>
        <button type="button" className="rounded-full border border-line px-3 py-1.5 text-sm" onClick={() => void ask()}>
          Score match ({ids.length})
        </button>
      </AiAction>
      {error && !wait ? <span className="text-xs text-accent-warm">{error}</span> : null}
      {quote ? <AiCostDialog quote={quote} onAccept={() => void run()} onCancel={() => setQuote(null)} /> : null}
      {wait ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div role="dialog" aria-modal="true" className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-lg border border-line bg-card p-4 shadow-paper">
            <ElfWait
              task="match"
              status={wait}
              progress={progress}
              summary={summary}
              error={error}
              onStop={() => (stopRef.current = true)}
            />
            {wait !== "running" ? (
              <>
                <ul className="mt-3 flex flex-col gap-1 text-sm">
                  {rows.map((row) => (
                    <li key={row.company}>
                      {row.company}: {row.score ?? row.error}
                    </li>
                  ))}
                </ul>
                <button type="button" className="mt-3 rounded-lg border border-line px-3 py-1.5 text-sm" onClick={() => setWait(null)}>
                  Close
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
