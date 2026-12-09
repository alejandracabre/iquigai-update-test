"use client";

import { useState } from "react";
import { commitLeadImport, fillLeadDescriptions, listLeadFiles, previewLeadCsv, previewLeadFile } from "@/app/actions/lead-import";
import { EnrichFlow } from "@/components/EnrichFlow";
import { MatchFlow } from "@/components/MatchRate";
import type { LeadPreview } from "@/lib/jobmcp-import";

export function ImportLeads({ label = "Import leads" }: { label?: string }) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [rows, setRows] = useState<LeadPreview[] | null>(null);
  const [showSkipped, setShowSkipped] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [recordIds, setRecordIds] = useState<string[]>([]);
  const [postingIds, setPostingIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function show() {
    setOpen(true);
    setError(null);
    setFiles(await listLeadFiles());
  }

  async function load(next: { rows: LeadPreview[] }) {
    setRows(next.rows);
    setSummary(null);
    setRecordIds([]);
    setPostingIds([]);
    setShowSkipped(false);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setPending(true);
    try {
      await load(await previewLeadCsv(await file.text()));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't read that file.");
    } finally {
      setPending(false);
    }
  }

  async function onSaved(name: string) {
    setError(null);
    setPending(true);
    try {
      await load(await previewLeadFile(name));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't read that file.");
    } finally {
      setPending(false);
    }
  }

  function toggle(url: string, picked: boolean) {
    setRows((current) => current?.map((row) => (row.url === url && row.status !== "duplicate" && row.status !== "skip" ? { ...row, picked } : row)) ?? null);
  }

  async function commit() {
    if (!rows) return;
    setPending(true);
    setError(null);
    try {
      const result = await commitLeadImport(rows);
      setSummary(result.summary);
      setRecordIds(result.recordIds);
      setPostingIds(result.postingIds);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't import those leads.");
    } finally {
      setPending(false);
    }
  }

  async function fetchDescriptions() {
    setPending(true);
    setError(null);
    try {
      const result = await fillLeadDescriptions(postingIds);
      setSummary((current) => `${current ?? "Imported."} Descriptions filled: ${result.filled}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't fetch those descriptions.");
    } finally {
      setPending(false);
    }
  }

  const visible = rows?.filter((row) => showSkipped || row.status !== "skip") ?? [];

  return (
    <>
      <button type="button" className="rounded-full border border-line px-3 py-1.5 text-sm" onClick={() => void show()}>
        {label}
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center">
          <div role="dialog" aria-modal="true" className="max-h-[85dvh] w-full max-w-3xl overflow-y-auto rounded-lg border border-line bg-card p-4 shadow-paper">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Import leads</h2>
              <button type="button" className="text-sm text-ink-muted" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input aria-label="Upload leads CSV" type="file" accept=".csv,text/csv" onChange={(event) => void onFile(event.target.files?.[0])} />
              {files.map((name) => (
                <button key={name} type="button" className="rounded-lg border border-line px-2 py-1 text-xs" onClick={() => void onSaved(name)}>
                  {name}
                </button>
              ))}
            </div>
            {rows ? (
              <>
                <label className="mt-3 flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={showSkipped} onChange={(event) => setShowSkipped(event.target.checked)} />
                  Show skipped
                </label>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-ink-muted">
                        <th className="px-2 py-1" />
                        <th className="px-2 py-1">Company</th>
                        <th className="px-2 py-1">Role</th>
                        <th className="px-2 py-1">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((row) => (
                        <tr key={`${row.groupKey}:${row.url}:${row.title}`} className="border-t border-line">
                          <td className="px-2 py-1">
                            <input
                              type="checkbox"
                              aria-label={`Import ${row.title}`}
                              checked={row.picked}
                              disabled={row.status === "duplicate" || row.status === "skip"}
                              onChange={(event) => toggle(row.url, event.target.checked)}
                            />
                          </td>
                          <td className="px-2 py-1">{row.company}</td>
                          <td className="px-2 py-1">{row.title}</td>
                          <td className="px-2 py-1 text-ink-muted">{statusText(row)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button type="button" className="mt-3 rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent disabled:opacity-60" disabled={pending} onClick={() => void commit()}>
                  {pending ? "Importing..." : "Import"}
                </button>
              </>
            ) : null}
            {summary ? <p className="mt-3 text-sm">{summary}</p> : null}
            {summary && recordIds.length ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" className="rounded-lg border border-line px-3 py-1.5 text-sm" disabled={pending} onClick={() => void fetchDescriptions()}>
                  Fetch descriptions
                </button>
                <MatchFlow ids={recordIds} />
                <EnrichFlow label="Enrich companies" ids={recordIds} onPatch={() => undefined} onRemove={() => undefined} />
              </div>
            ) : null}
            {error ? <p className="mt-2 text-sm text-accent-warm">{error}</p> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

function statusText(row: LeadPreview): string {
  if (row.status === "new") return "New company";
  if (row.status === "duplicate") return "Duplicate role";
  if (row.status === "skip") return "Skip";
  return row.stageLabel ?? "Existing card";
}
