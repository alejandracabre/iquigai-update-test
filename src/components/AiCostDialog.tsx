"use client";

import { formatUsd, type AiQuote } from "@/lib/ai-prices";

export function AiCostDialog({
  quote,
  pending = false,
  onAccept,
  onCancel,
}: {
  quote: AiQuote;
  pending?: boolean;
  onAccept: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-cost-title"
        className="w-full max-w-md rounded-lg border border-line bg-card p-4 shadow-paper"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="ai-cost-title" className="text-base font-semibold">
          This uses your Anthropic account and costs money.
        </h2>
        <p className="mt-3 text-sm">
          {quote.count} {quote.unit} · about {formatUsd(quote.low)} to {formatUsd(quote.high)}
        </p>
        <p className="mt-2 text-sm text-ink-muted">{quote.explanation}</p>
        <p className="mt-3 text-sm">
          Spent this month: {formatUsd(quote.spent)} of {formatUsd(quote.limit)}
        </p>
        {quote.blocked ? <p className="mt-3 text-sm text-accent-warm">{quote.blocked}</p> : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="rounded-lg border border-line px-3 py-1.5 text-sm" onClick={onCancel}>
            Cancel
          </button>
          {quote.blocked ? null : (
            <button
              type="button"
              disabled={pending}
              className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent disabled:opacity-60"
              onClick={onAccept}
            >
              {pending ? "Starting..." : "Accept and run"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
