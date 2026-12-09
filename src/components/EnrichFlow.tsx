"use client";

import { useRef, useState } from "react";
import { acceptEnrichment, mergeRecords } from "@/app/actions/enrich";
import { getAiQuote } from "@/app/actions/ai-spend";
import { AiAction } from "@/components/AiAction";
import { AiCostDialog } from "@/components/AiCostDialog";
import { handoffPrompt } from "@/lib/ai-handoff";
import { ElfWait } from "@/components/ElfWait";
import { formatUsd, type AiQuote } from "@/lib/ai-prices";
import { postJson } from "@/lib/client-fetch";
import type { EnrichCompanyResult, EnrichPatch, EnrichRow } from "@/lib/enrich";

type Phase = "closed" | "confirm" | "running" | "review";

export function EnrichFlow({
  label,
  ids,
  onPatch,
  onRemove,
}: {
  label: string;
  ids: string[];
  onPatch: (id: string, patch: EnrichPatch) => void;
  onRemove: (id: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>("closed");
  const [quote, setQuote] = useState<AiQuote | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0, cost: 0, roles: 0 });
  const [results, setResults] = useState<EnrichCompanyResult[]>([]);
  const [resolved, setResolved] = useState<Set<string>>(new Set());
  const [headline, setHeadline] = useState("");
  const [fatal, setFatal] = useState<string | null>(null);
  const [buttonError, setButtonError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const stopRef = useRef(false);

  async function openConfirm() {
    setFatal(null);
    setRowError(null);
    setButtonError(null);
    try {
      const next = await getAiQuote("enrich", ids.length);
      setQuote(next);
      setPhase("confirm");
    } catch (error) {
      setButtonError(error instanceof Error ? error.message : "Couldn't check the cost.");
    }
  }

  function close() {
    stopRef.current = true;
    setPhase("closed");
    setQuote(null);
  }

  async function run() {
    if (!quote || quote.blocked) return;
    stopRef.current = false;
    setFatal(null);
    setResults([]);
    setResolved(new Set());
    setProgress({ done: 0, total: ids.length, cost: 0, roles: 0 });
    setPhase("running");
    const found: EnrichCompanyResult[] = [];
    let runId: string | null = null;
    let cost = 0;
    let researched = 0;
    let roles = 0;
    let halted = false;
    let firstError: string | null = null;
    for (let index = 0; index < ids.length; index += 1) {
      if (stopRef.current) {
        halted = true;
        break;
      }
      const id = ids[index];
      if (!id) continue;
      setProgress({ done: index, total: ids.length, cost, roles });
      const rolesBody = await postEnrich({ accepted: true, ids: [id], runId, step: "roles" });
      if (rolesBody.blocked || hardStop(rolesBody.fatal)) {
        halted = true;
        const row = mergeCompany(rolesBody.results[0], undefined, rolesBody.fatal, null);
        if (row) found.push(row);
        setResults([...found]);
        setFatal(rolesBody.blocked || rolesBody.fatal);
        break;
      }
      roles += rolesBody.roles ?? 0;
      if (stopRef.current) {
        halted = true;
        const row = mergeCompany(rolesBody.results[0], undefined, rolesBody.fatal, null);
        if (row) found.push(row);
        setResults([...found]);
        break;
      }
      const researchBody = await postEnrich({ accepted: true, ids: [id], runId, step: "research" });
      if (researchBody.runId) runId = researchBody.runId;
      if (researchBody.cost) cost = researchBody.cost;
      researched = researchBody.items || researched;
      const row = mergeCompany(rolesBody.results[0], researchBody.results[0], rolesBody.fatal, researchBody.fatal);
      if (row) found.push(row);
      setResults([...found]);
      setProgress({ done: index + 1, total: ids.length, cost, roles });
      const reason = researchBody.blocked || researchBody.fatal || rolesBody.fatal;
      if (reason && !firstError) {
        firstError = reason;
        setFatal(reason);
      }
      if (researchBody.blocked || hardStop(researchBody.fatal)) {
        halted = true;
        break;
      }
    }
    const count = researched || found.length;
    const roleNote = roles > 0 ? `. ${roles} open PM ${roles === 1 ? "role" : "roles"} found` : "";
    setHeadline(`${halted ? "Stopped" : "Done"}: ${count} ${count === 1 ? "company" : "companies"}, ${formatUsd(cost)}${roleNote}`);
    setPhase("review");
  }

  function hide(id: string, field: string) {
    setResolved((current) => new Set(current).add(`${id}:${field}`));
  }

  async function accept(companyId: string, row: EnrichRow, allowDuplicate = false) {
    const key = `${companyId}:${row.field}`;
    setBusyKey(key);
    setRowError(null);
    try {
      const result = await acceptEnrichment({
        id: companyId,
        fields: [{ field: row.field, value: row.suggested, source: row.source, overwrite: row.overwrite, allowDuplicate }],
      });
      if (result.duplicates.length && !allowDuplicate) {
        setRowError(`${result.duplicates[0]?.company ?? "Another card"} already has this website.`);
        return;
      }
      onPatch(companyId, result.patch);
      hide(companyId, row.field);
    } catch (error) {
      setRowError(error instanceof Error ? error.message : "Couldn't save that field.");
    } finally {
      setBusyKey(null);
    }
  }

  async function acceptAll() {
    setRowError(null);
    const pending = results
      .map((company) => ({
        ...company,
        rows: company.rows.filter((row) => !row.duplicate && !resolved.has(`${company.id}:${row.field}`)),
      }))
      .filter((company) => company.rows.length > 0);
    for (const company of pending) {
      try {
        const result = await acceptEnrichment({
          id: company.id,
          fields: company.rows.map((row) => ({ field: row.field, value: row.suggested, source: row.source, overwrite: row.overwrite })),
        });
        onPatch(company.id, result.patch);
        for (const row of company.rows) hide(company.id, row.field);
        if (result.duplicates.length) setRowError(`${result.duplicates[0]?.company ?? "Another card"} already has this website.`);
      } catch (error) {
        setRowError(error instanceof Error ? error.message : "Couldn't save those fields.");
        break;
      }
    }
  }

  async function merge(companyId: string, row: EnrichRow) {
    if (!row.duplicate) return;
    setBusyKey(`${companyId}:${row.field}`);
    setRowError(null);
    try {
      await mergeRecords(row.duplicate.id, companyId);
      onRemove(companyId);
      setResults((current) => current.filter((company) => company.id !== companyId));
    } catch (error) {
      setRowError(error instanceof Error ? error.message : "Couldn't merge those cards.");
    } finally {
      setBusyKey(null);
    }
  }

  const openRows = results.flatMap((company) => company.rows.filter((row) => !resolved.has(`${company.id}:${row.field}`)));
  const printed = new Set<string>();
  if (fatal) printed.add(fatal);

  return (
    <>
      <AiAction prompt={handoffPrompt("enrich", { ids })}>
        <button type="button" disabled={!ids.length} title={ids.length ? "Fill empty company fields" : "Nothing missing"} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-50" onClick={() => void openConfirm()}>
          {label}
        </button>
      </AiAction>
      {buttonError ? <span className="text-xs text-accent-warm">{buttonError}</span> : null}
      {phase === "confirm" && quote ? <AiCostDialog quote={quote} onAccept={() => void run()} onCancel={close} /> : null}
      {phase === "running" || phase === "review" ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="enrich-review-title" className="max-h-[85dvh] w-full max-w-2xl overflow-y-auto rounded-lg border border-line bg-card p-4 shadow-paper">
            <div className="flex items-start justify-between gap-3">
              <h2 id="enrich-review-title" className="text-base font-semibold">
                {phase === "running" ? "Enriching" : "Review suggestions"}
              </h2>
              {phase === "review" ? (
                <button type="button" className="rounded-lg border border-line px-3 py-1.5 text-sm" onClick={close}>
                  Close
                </button>
              ) : null}
            </div>
            <div className="mt-3">
              <ElfWait
                task="enrich"
                status={phase === "running" ? "running" : fatal ? "error" : "done"}
                progress={`${progress.done} of ${progress.total} · 1 company at a time · ${formatUsd(progress.cost)} so far`}
                summary={headline}
                error={fatal}
                onStop={() => (stopRef.current = true)}
              />
            </div>
            <p className="text-xs text-ink-muted">One company at a time. Roles are saved before the AI research. Stop finishes the current step.</p>
            {rowError ? <p className="mt-2 text-sm text-accent-warm">{rowError}</p> : null}
            {phase === "review" && openRows.length ? (
              <button type="button" className="mt-3 rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent" onClick={() => void acceptAll()}>
                Accept all
              </button>
            ) : null}
            {phase === "review" && !openRows.length && !fatal ? <p className="mt-3 text-sm">Nothing new to fill.</p> : null}
            <div className="mt-3 flex flex-col gap-4">
              {results.map((company) => {
                const rows = company.rows.filter((row) => !resolved.has(`${company.id}:${row.field}`));
                const message = takeError(company.error, printed);
                if (!rows.length && !message) return null;
                return (
                  <section key={company.id}>
                    <h3 className="text-sm font-semibold">{company.company}</h3>
                    {message ? <p className="text-sm text-accent-warm">{message}</p> : null}
                    {rows.map((row) => (
                      <div key={row.field} className="mt-2 rounded-lg border border-line p-2 text-sm">
                        <p className="font-medium">
                          {row.label}
                          {row.overwrite ? <span className="ml-2 text-xs text-ink-muted">Refresh</span> : null}
                        </p>
                        <p className="text-ink-muted">Current: {row.current || "Empty"}</p>
                        <p>Suggested: {row.suggested}</p>
                        <a href={row.source} target="_blank" rel="noreferrer" className="text-accent">
                          Source
                        </a>
                        {row.duplicate ? (
                          <p className="mt-1 text-accent-warm">
                            {row.duplicate.company} already has this website.
                          </p>
                        ) : null}
                        <div className="mt-2 flex flex-wrap gap-2">
                          {row.duplicate ? (
                            <>
                              <button type="button" className="rounded-lg border border-line px-2 py-1 text-xs" disabled={busyKey !== null} onClick={() => void merge(company.id, row)}>
                                Merge into {row.duplicate.company}
                              </button>
                              <button type="button" className="rounded-lg border border-line px-2 py-1 text-xs" disabled={busyKey !== null} onClick={() => void accept(company.id, row, true)}>
                                Keep separate
                              </button>
                            </>
                          ) : (
                            <button type="button" className="rounded-lg border border-line px-2 py-1 text-xs" disabled={busyKey !== null} onClick={() => void accept(company.id, row)}>
                              Accept
                            </button>
                          )}
                          <button type="button" className="rounded-lg border border-line px-2 py-1 text-xs" onClick={() => hide(company.id, row.field)}>
                            Skip
                          </button>
                        </div>
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

type EnrichResponse = {
  blocked: string | null;
  results: EnrichCompanyResult[];
  cost: number;
  items: number;
  runId: string | null;
  fatal: string | null;
  roles?: number;
  error?: string;
};

const emptyEnrich: EnrichResponse = { blocked: null, results: [], cost: 0, items: 0, runId: null, fatal: null, roles: 0 };

function hardStop(message: string | null): boolean {
  if (!message) return false;
  return message === "AI key missing" || message === "AI key was rejected" || message === "Sign in first" || message === "Bad origin" || message.startsWith("Accept the cost");
}

async function postEnrich(body: { accepted: true; ids: string[]; runId: string | null; step: "roles" | "research" }): Promise<EnrichResponse> {
  try {
    return await postJson<EnrichResponse>("/crm/api/enrich", body);
  } catch (error) {
    return { ...emptyEnrich, fatal: error instanceof Error ? error.message : "Took too long, try again" };
  }
}

function mergeCompany(
  rolesRow: EnrichCompanyResult | undefined,
  researchRow: EnrichCompanyResult | undefined,
  rolesFatal: string | null,
  researchFatal: string | null,
): EnrichCompanyResult | null {
  const base = researchRow ?? rolesRow;
  if (!base) return null;
  const error = researchFatal || base.error || rolesFatal || rolesRow?.error || null;
  return { ...base, rows: researchRow?.rows ?? [], error };
}

function takeError(error: string | null, printed: Set<string>) {
  if (!error || printed.has(error)) return null;
  printed.add(error);
  return error;
}
