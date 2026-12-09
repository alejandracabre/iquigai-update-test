"use client";

import { useEffect, useRef, useState } from "react";
import { getJobDescription, loadMatch, saveJobText } from "@/app/actions/match";
import { errorText } from "@/lib/error-text";

const quiet = "cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm disabled:opacity-60";

// The job description text: get it from the job post link, or paste it.
// onSaved runs after a new text is saved, so the match can run on its own.
// onLoaded tells the drawer whether a description exists, so its summary agrees.
export function JobDescription({ recordId, url, reloadKey = 0, onSaved, onLoaded }: { recordId: string; url: string; reloadKey?: number; onSaved: () => void; onLoaded?: (hasJd: boolean) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [hasJd, setHasJd] = useState(false);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);

  const loaded = useRef(onLoaded);
  useEffect(() => {
    loaded.current = onLoaded;
  });

  useEffect(() => {
    let live = true;
    void loadMatch(recordId)
      .then((view) => {
        if (!live) return;
        setText(view.jobText);
        setHasJd(view.hasJd);
        loaded.current?.(view.hasJd);
      })
      .catch(() => {
        if (live) setText("");
      });
    return () => {
      live = false;
    };
  }, [recordId, reloadKey]);

  async function fetchIt() {
    setBusy(true);
    setReason(null);
    setNote(null);
    try {
      const result = await getJobDescription(recordId, url);
      if (!result.ok) {
        setReason(result.reason);
        setEditing(true);
        return;
      }
      const view = await loadMatch(recordId);
      setText(view.jobText);
      setHasJd(view.hasJd);
      setNote(`Saved from ${result.source}, ${result.words} words.`);
      onSaved();
    } catch (caught) {
      setReason(errorText(caught, "Couldn't get the job description. Paste it instead."));
      setEditing(true);
    } finally {
      setBusy(false);
    }
  }

  async function savePasted() {
    setBusy(true);
    setReason(null);
    try {
      await saveJobText(recordId, draft);
      const view = await loadMatch(recordId);
      setText(view.jobText);
      setHasJd(view.hasJd);
      setEditing(false);
      setNote(draft.trim() ? "Description saved." : "Description removed.");
      onSaved();
    } catch (caught) {
      setReason(errorText(caught, "Couldn't save that description."));
    } finally {
      setBusy(false);
    }
  }

  if (text === null) return <p className="text-sm text-ink-muted">Loading the description...</p>;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="flex flex-col gap-2 text-sm">
      {hasJd ? (
        <p className="text-ink-muted">{words ? `Description saved, ${words} words.` : "Description saved from the role check."}</p>
      ) : url.trim() ? (
        <button type="button" disabled={busy} className={`${quiet} self-start font-semibold text-accent`} onClick={() => void fetchIt()}>
          {busy ? "Getting the description..." : "Get job description"}
        </button>
      ) : (
        <p className="text-ink-muted">Add the job post link, or paste the description.</p>
      )}
      {note ? <p role="status" className="text-accent">{note}</p> : null}
      {reason ? <p role="alert" className="text-accent-warm">{reason}</p> : null}
      {editing ? (
        <>
          <textarea
            aria-label="Job description"
            value={draft}
            rows={6}
            placeholder="Paste the job description"
            onChange={(event) => setDraft(event.target.value)}
            className="rounded-lg border border-line bg-card px-2 py-2"
          />
          <div className="flex gap-2">
            <button type="button" disabled={busy} className={quiet} onClick={() => void savePasted()}>
              Save description
            </button>
            <button type="button" className="cursor-pointer text-xs text-ink-muted" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <div className="flex gap-3 text-xs">
          <button
            type="button"
            className="cursor-pointer text-accent"
            onClick={() => {
              setDraft(text);
              setEditing(true);
            }}
          >
            {words ? "View or edit" : "Paste it"}
          </button>
          {hasJd && url.trim() ? (
            <button type="button" disabled={busy} className="cursor-pointer text-ink-muted" onClick={() => void fetchIt()}>
              {busy ? "Getting..." : "Get it again"}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
