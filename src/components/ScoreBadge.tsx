"use client";

import { useEffect, useRef, useState } from "react";
import { formatUsd } from "@/lib/ai-prices";

export type ScoreDetail = {
  reasons: string[];
  missing: string[];
  cost: number | null;
};

export function ScoreBadge({
  score,
  reasons = [],
  missing = [],
  cost = null,
  load,
}: {
  score: number;
  reasons?: string[];
  missing?: string[];
  cost?: number | null;
  load?: () => Promise<ScoreDetail>;
}) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<ScoreDetail>({ reasons, missing, cost });
  const root = useRef<HTMLSpanElement>(null);
  const signature = `${score}|${reasons.join("\n")}|${missing.join("\n")}|${cost ?? ""}`;
  const [detailKey, setDetailKey] = useState(signature);
  if (signature !== detailKey) {
    setDetailKey(signature);
    setDetail({ reasons, missing, cost });
  }

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const tone =
    score >= 70
      ? "bg-accent text-on-accent"
      : score >= 50
        ? "bg-[#e8d7c3] text-[#6b4e32]"
        : "bg-divider text-ink-muted";

  return (
    <span ref={root} className="relative inline-flex">
      <button
        type="button"
        className={`shrink-0 cursor-pointer rounded-full px-1.5 text-xs font-semibold leading-4 ${tone}`}
        aria-label={`Match ${score}`}
        aria-expanded={open}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          const next = !open;
          setOpen(next);
          if (next && load) {
            void load().then(setDetail).catch(() => undefined);
          }
        }}
      >
        {score}
      </button>
      {open ? (
        <span
          className="absolute left-0 top-full z-30 mt-1 w-56 rounded-lg border border-line bg-card p-2 text-left text-xs font-normal text-ink shadow-paper"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          {detail.reasons.length ? (
            <ul className="list-disc pl-4">
              {detail.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-muted">No reasons stored.</p>
          )}
          {detail.missing.length ? <p className="mt-1 text-ink-muted">Missing: {detail.missing.join(", ")}</p> : null}
          {detail.cost != null ? <p className="mt-1 text-ink-muted">{formatUsd(detail.cost)}</p> : null}
        </span>
      ) : null}
    </span>
  );
}
