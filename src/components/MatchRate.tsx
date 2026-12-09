"use client";

import { useEffect, useRef, useState } from "react";
import { loadMatch, pendingMatches, quoteMatch, saveJobText, saveMatchOverride, scorePosting } from "@/app/actions/match";
import { postJson } from "@/lib/client-fetch";
import { AiAction } from "@/components/AiAction";
import { AiCostDialog } from "@/components/AiCostDialog";
import { handoffPrompt } from "@/lib/ai-handoff";
import { ElfWait } from "@/components/ElfWait";
import { formatUsd, type AiQuote } from "@/lib/ai-prices";

export function MatchRate({
  recordId,
  onScored,
}: {
  recordId: string;
  onScored: (score: number | null) => void;
}) {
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
      if (live) setError(caught instanceof Error ? caught.message : "Couldn't load the match.");
    });
    return () => {
      live = false;
    };
  }, [recordId]);

  async function saveText() {
    setError(null);
    try {
      await saveJobText(recordId, draft);
      setView(await loadMatch(recordId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save that description.");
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
      setError(caught instanceof Error ? caught.message : "Couldn't check the cost.");
    }
  }

  async function score(items = queue.current) {
    setQuote(null);
    const batch = items.length > 1;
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
      setError(caught instanceof Error ? caught.message : "Couldn't score that role.");
      if (batch) setWait("error");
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
      setError(caught instanceof Error ? caught.message : "Couldn't save that number.");
    }
  }

  if (!view) return <p className="text-sm text-ink-muted">Match rate</p>;

  return (
    <div className="flex flex-col gap-2 text-sm">
      {view.companyFit != null ? (
        <p className="text-ink-muted" title="Estimated from industry and stage, not from my CV.">
          Company fit (research estimate) · {view.companyFit}
        </p>
      ) : null}
      {view.score == null && !view.override ? (
        <p className="text-ink-muted">No score yet: add a job post or check roles</p>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <p>
          {view.override ? <span className="text-xs text-ink-muted">Override {view.score}</span> : null}
          {view.stale ? <span className="text-xs text-accent-warm">Out of date</span> : null}
        </p>
        {view.hasCv && view.hasJd ? (
          <AiAction prompt={handoffPrompt("match", { recordId })}>
            <button type="button" className="cursor-pointer text-accent" onClick={() => void ask()}>
              {view.score == null ? "Score" : "Score again"}
            </button>
          </AiAction>
        ) : null}
      </div>
      {!view.hasCv ? <p className="text-ink-muted">Add a master CV in Settings to score this role.</p> : null}
      {view.hasCv && !view.hasJd ? (
        <>
          <textarea
            aria-label="Job description"
            value={draft}
            rows={4}
            placeholder="Paste the job description"
            onChange={(event) => setDraft(event.target.value)}
            className="rounded-lg border border-line bg-card px-2 py-2"
          />
          <button type="button" className="self-start rounded-lg border border-line px-2 py-1 text-xs" onClick={() => void saveText()}>
            Save description
          </button>
        </>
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
      setError(caught instanceof Error ? caught.message : "Couldn't check the cost.");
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
      setError(caught instanceof Error ? caught.message : "Couldn't score those cards.");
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
