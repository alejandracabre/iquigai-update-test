"use client";

import { useEffect, useRef, useState } from "react";

export function LeadScoreMark({
  score,
  verdict,
  reasons,
  confidence,
}: {
  score: number | null;
  verdict: string | null;
  reasons: string[];
  confidence: string | null;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const low = confidence === "low" || (score == null && verdict === "unsure");

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (!low && score == null) return null;

  const tone = low || score == null ? "border border-line text-ink-muted" : "border border-ink text-ink";
  const label = low || score == null ? "Low" : `Lead ${score}`;

  return (
    <span ref={root} className="relative inline-flex">
      <button
        type="button"
        className={`cursor-pointer rounded-full bg-card px-1.5 text-xs font-semibold leading-4 ${tone}`}
        aria-label={low || score == null ? "Low confidence" : `Lead score ${score}`}
        aria-expanded={open}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((current) => !current);
        }}
      >
        {label}
      </button>
      {open ? (
        <span
          className="absolute left-0 top-full z-30 mt-1 w-56 rounded-lg border border-line bg-card p-2 text-left text-xs font-normal text-ink shadow-paper"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <p className="text-ink-muted">{verdict === "unsure" ? "Unsure" : verdict === "good" ? "Looks good" : verdict === "bad" ? "Looks bad" : "No verdict"}</p>
          {reasons.length ? (
            <ul className="mt-1 list-disc pl-4">
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-ink-muted">No reasons stored.</p>
          )}
        </span>
      ) : null}
    </span>
  );
}
