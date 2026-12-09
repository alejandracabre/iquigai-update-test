"use client";

import { useState } from "react";
import { saveMasterCv } from "@/app/actions/match";
import { errorText } from "@/lib/error-text";

export function MasterCvForm({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith(".txt") && !name.endsWith(".md")) {
      setError("Upload a .txt or .md file, or paste the text.");
      return;
    }
    setText(await file.text());
    setSaved(false);
  }

  async function save() {
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      await saveMasterCv(text);
      setSaved(true);
    } catch (caught) {
      setError(errorText(caught, "Couldn't save the Master CV."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 px-3 py-3 text-sm">
      <p className="text-ink-muted">
        Your complete CV, not the polished one. Everything you&apos;ve done, your must-haves and your deal breakers, with no length limit. Your AI reads
        it before scoring a role, drafting a message, or tailoring a CV for each role. For your AI only. Never apply with it.
      </p>
      <textarea aria-label="Master CV" value={text} rows={8} onChange={(event) => setText(event.target.value)} className="rounded-lg border border-line bg-card px-2 py-2" />
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Upload Master CV text" type="file" accept=".txt,.md,text/plain" onChange={(event) => void onFile(event.target.files?.[0])} />
        <button type="button" disabled={pending} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent disabled:opacity-60" onClick={() => void save()}>
          {pending ? "Saving..." : "Save"}
        </button>
        {saved ? <span className="text-ink-muted">Saved</span> : null}
      </div>
      {error ? <p className="text-accent-warm">{error}</p> : null}
    </div>
  );
}
