"use client";

import { useState } from "react";
import { previewLeadRescore, runLeadRescore } from "@/app/actions/lead-score";
import { AiAction } from "@/components/AiAction";
import { handoffPrompt } from "@/lib/ai-handoff";
import { formatScoreCost } from "@/lib/lead-score";

type Preview = {
  leads: number;
  low: number | null;
  high: number | null;
  blocked: string | null;
  note: string;
};

export function RescoreLeads() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function look() {
    setPending(true);
    setError(null);
    setResult(null);
    try {
      setPreview(await previewLeadRescore());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't count the leads.");
    } finally {
      setPending(false);
    }
  }

  async function run() {
    setPending(true);
    setError(null);
    try {
      const done = await runLeadRescore();
      setPreview(null);
      setResult(`Rescored ${done.scored} leads${done.failed ? `, ${done.failed} failed` : ""}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The rescore did not finish.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4 text-sm">
      <h3 className="font-semibold">Rescore existing leads</h3>
      <p className="text-ink-muted">New leads are scored when they are created. This scores the leads already on the board, after you see the count and the cost.</p>
      <AiAction prompt={handoffPrompt("rescore", {})}>
        <button type="button" disabled={pending} className="w-fit cursor-pointer rounded-lg border border-line px-3 py-2 font-semibold disabled:opacity-60" onClick={() => void look()}>
          {pending && !preview ? "Checking..." : "Rescore existing leads"}
        </button>
      </AiAction>
      {preview ? (
        <div className="flex flex-col items-start gap-2">
          <p>
            {preview.leads} {preview.leads === 1 ? "lead" : "leads"}. {preview.low === null || preview.high === null ? "Estimated cost unknown." : `Estimated cost ${formatScoreCost(preview.low)} to ${formatScoreCost(preview.high)}.`}
          </p>
          <p className="text-ink-muted">{preview.note}</p>
          {preview.blocked ? <p className="text-accent-warm">{preview.blocked}</p> : null}
          {preview.leads > 0 && !preview.blocked ? (
            <button type="button" disabled={pending} className="cursor-pointer rounded-lg bg-accent px-3 py-2 font-semibold text-on-accent disabled:opacity-60" onClick={() => void run()}>
              {pending ? "Rescoring..." : "Run rescore"}
            </button>
          ) : null}
        </div>
      ) : null}
      {result ? <p role="status">{result}</p> : null}
      {error ? <p className="text-accent-warm">{error}</p> : null}
    </div>
  );
}
