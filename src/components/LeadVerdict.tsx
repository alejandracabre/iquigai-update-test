"use client";

import { useState } from "react";
import { disqualifyReasons, GOOD_LEAD_REASONS } from "@/lib/lead-quality";
import { errorText } from "@/lib/error-text";

export function LeadVerdict({
  pipeline,
  pending = false,
  onGood,
  onBad,
}: {
  pipeline: string;
  pending?: boolean;
  onGood: (reasons: string[], note: string) => Promise<void>;
  onBad: (reasons: string[], note: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<"good" | "bad" | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reasons = mode === "good" ? GOOD_LEAD_REASONS : disqualifyReasons(pipeline);

  function open(next: "good" | "bad") {
    setMode(next);
    setPicked([]);
    setNote("");
    setOther("");
    setError(null);
  }

  function toggle(reason: string) {
    setPicked((current) => (current.includes(reason) ? current.filter((item) => item !== reason) : [...current, reason]));
  }

  async function save() {
    if (!mode) return;
    if (mode === "bad" && picked.length === 0) {
      setError("Choose at least one reason.");
      return;
    }
    const custom = other.trim().replace(/\s+/g, " ");
    if (picked.includes("Other") && !custom) {
      setError("Add the other reason.");
      return;
    }
    const reasons = picked.includes("Other") ? [...picked.filter((reason) => reason !== "Other"), `Other: ${custom}`] : picked;
    setBusy(true);
    setError(null);
    try {
      if (mode === "good") await onGood(reasons, note);
      else await onBad(reasons, note);
      setMode(null);
    } catch (caught) {
      setError(errorText(caught, "Couldn't save that."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="flex flex-col gap-2"
      onPointerDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending || busy} className="cursor-pointer rounded-lg border border-line px-2 py-1 text-xs" onClick={() => open("good")}>
          Good lead
        </button>
        <button type="button" disabled={pending || busy} className="cursor-pointer rounded-lg border border-line px-2 py-1 text-xs" onClick={() => open("bad")}>
          Disqualify
        </button>
      </div>
      {mode ? (
        <div className="rounded-lg border border-line bg-card p-3">
          <p className="text-sm font-semibold">{mode === "good" ? "Good lead" : "Disqualify"}</p>
          <p className="mt-1 text-xs text-ink-muted">{mode === "good" ? "Reasons are optional." : "Choose one or more reasons. The card leaves the board."}</p>
          <div className="mt-2 flex flex-col gap-1">
            {reasons.map((reason) => (
              <label key={reason} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={picked.includes(reason)} onChange={() => toggle(reason)} />
                {reason}
              </label>
            ))}
          </div>
          {picked.includes("Other") ? (
            <label className="mt-2 flex flex-col gap-1 text-sm">
              Other reason
              <input
                value={other}
                onChange={(event) => setOther(event.target.value)}
                maxLength={80}
                className="rounded-lg border border-line px-2 py-1"
              />
            </label>
          ) : null}
          <label className="mt-2 flex flex-col gap-1 text-sm">
            Note
            <input value={note} onChange={(event) => setNote(event.target.value)} className="rounded-lg border border-line px-2 py-1" />
          </label>
          {error ? <p className="mt-2 text-sm text-accent-warm">{error}</p> : null}
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={busy} className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent disabled:opacity-60" onClick={() => void save()}>
              {busy ? "Saving..." : "Save"}
            </button>
            <button type="button" className="cursor-pointer text-sm text-ink-muted" onClick={() => setMode(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
