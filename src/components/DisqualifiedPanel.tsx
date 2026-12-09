"use client";

import { useEffect, useState } from "react";
import { loadDisqualifiedLeads, restoreLead } from "@/app/actions/lead-quality";
import { formatDisplayDate } from "@/lib/dates";
import { disqualifiedReasonOptions, disqualifiedSourceLabel, filterDisqualified, type DisqualifiedRow } from "@/lib/disqualified-list";
import { errorText } from "@/lib/error-text";

export function DisqualifiedPanel({
  pipeline,
  listenForEscape,
  onClose,
  onOpen,
  onRestored,
}: {
  pipeline: string;
  listenForEscape: boolean;
  onClose: () => void;
  onOpen: (id: string) => void;
  onRestored: (id: string) => void;
}) {
  const [rows, setRows] = useState<DisqualifiedRow[]>([]);
  const [reason, setReason] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedPipeline, setLoadedPipeline] = useState(pipeline);
  const [pendingId, setPendingId] = useState<string | null>(null);
  if (pipeline !== loadedPipeline) {
    setLoadedPipeline(pipeline);
    setLoading(true);
    setError(null);
  }

  useEffect(() => {
    let active = true;
    void loadDisqualifiedLeads(pipeline)
      .then((next) => {
        if (active) setRows(next);
      })
      .catch(() => {
        if (active) setError("Couldn't load disqualified leads.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pipeline]);

  useEffect(() => {
    if (!listenForEscape) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listenForEscape, onClose]);

  const visible = filterDisqualified(rows, reason);
  const options = disqualifiedReasonOptions(rows);

  async function restore(id: string) {
    setPendingId(id);
    setError(null);
    try {
      await restoreLead(id);
      setRows((current) => current.filter((row) => row.id !== id));
      onRestored(id);
    } catch (caught) {
      setError(errorText(caught, "Couldn't restore that lead."));
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-ink/40" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="disqualified-title"
        className="fixed inset-0 flex flex-col bg-card md:left-1/2 md:top-1/2 md:h-[min(720px,80vh)] md:w-[min(720px,92vw)] md:-translate-x-1/2 md:-translate-y-1/2 md:overflow-hidden md:rounded-[12px] md:shadow-paper"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id="disqualified-title" className="text-xl font-semibold">
              Disqualified
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">Newest first</p>
          </div>
          <button type="button" aria-label="Close" className="cursor-pointer rounded-lg px-2 py-1 text-lg leading-none text-ink-muted" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <label className="flex items-center gap-2 text-sm">
            Reason
            <select
              aria-label="Filter by reason"
              className="rounded-lg border border-line bg-card px-2 py-1"
              value={options.includes(reason) || reason === "all" ? reason : "all"}
              onChange={(event) => setReason(event.target.value)}
            >
              <option value="all">All reasons</option>
              {options.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          {loading ? <p className="mt-4 text-sm text-ink-muted">Loading...</p> : null}
          {error ? <p className="mt-4 text-sm text-accent-warm">{error}</p> : null}
          {!loading && visible.length === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">{rows.length === 0 ? "No disqualified leads." : "No leads with that reason."}</p>
          ) : null}
          <ul className="mt-3 flex flex-col">
            {visible.map((row) => (
              <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-line py-3">
                <div className="min-w-0">
                  <button type="button" className="cursor-pointer text-left text-sm font-semibold text-ink hover:text-accent" onClick={() => onOpen(row.id)}>
                    {row.company}
                  </button>
                  {row.role ? <p className="text-sm text-ink-muted">{row.role}</p> : null}
                  <p className="mt-1 text-xs text-ink-muted">
                    {row.reasons.length ? row.reasons.join(" · ") : "No reason"}
                    <span> · </span>
                    {formatDisplayDate(new Date(row.date))}
                    <span> · </span>
                    {disqualifiedSourceLabel(row.source)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={pendingId === row.id}
                  className="cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm font-semibold disabled:opacity-60"
                  onClick={() => void restore(row.id)}
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
