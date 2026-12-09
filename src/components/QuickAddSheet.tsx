"use client";

import { useState } from "react";
import { createRecord } from "@/app/actions/records";
import { StageChips } from "@/components/StageChips";
import { usePipelineLabels, useSecondPipeline } from "@/components/PipelineProvider";
import { CLOSED_REASONS, PIPELINES, stagesFor, type Pipeline } from "@/lib/constants";
import { errorText } from "@/lib/error-text";

export function QuickAddSheet({ pipeline, onClose }: { pipeline: Pipeline; onClose: () => void }) {
  const labels = usePipelineLabels();
  const second = useSecondPipeline();
  const choices = second ? PIPELINES : PIPELINES.filter((item) => item === "job");
  const [current, setCurrent] = useState<Pipeline>(pipeline);
  const [stage, setStage] = useState<string>(stagesFor(pipeline)[0]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const stages = stagesFor(current);
  const needsReason = stage === "Discarded";
  const reasons = CLOSED_REASONS;

  function choosePipeline(next: Pipeline) {
    setCurrent(next);
    setStage(stagesFor(next)[0]);
    setReason("");
  }

  async function onSubmit(formData: FormData) {
    setError(null);
    const company = String(formData.get("company") ?? "").trim();
    if (!company) {
      setError("Add a company.");
      return;
    }
    if (needsReason && !reason) {
      setError("Pick a label.");
      return;
    }
    setPending(true);
    try {
      await createRecord({
        pipeline: current,
        stage,
        name: company,
        company,
        link: String(formData.get("link") ?? ""),
        closedReason: needsReason ? (reason as (typeof CLOSED_REASONS)[number]) : null,
      });
      onClose();
    } catch (caught) {
      setError(errorText(caught, "Couldn't add that company."));
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-3 sm:items-center">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-add-title"
        className="w-full max-w-md rounded-lg border border-line bg-card p-4 shadow-paper"
        action={onSubmit}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="quick-add-title" className="text-lg font-semibold">
            Add a company
          </h2>
          <button type="button" className="cursor-pointer text-sm text-ink-muted" onClick={onClose}>
            Close
          </button>
        </div>
        <label className="mt-4 flex flex-col gap-1 text-sm">
          Company
          <input name="company" required autoFocus className="rounded-lg border border-line bg-card px-3 py-2" />
        </label>
        {choices.length > 1 ? (
        <div className="mt-3 flex gap-2" role="group" aria-label="Pipeline">
          {choices.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={current === item}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm ${current === item ? "bg-accent text-on-accent" : "border border-line"}`}
              onClick={() => choosePipeline(item)}
            >
              {labels[item]}
            </button>
          ))}
        </div>
        ) : null}
        <div className="mt-3 flex flex-col gap-1 text-sm">
          Stage
          <StageChips
            stages={stages}
            value={stage}
            onChange={(next) => {
              setStage(next);
              setReason("");
            }}
          />
        </div>
        {needsReason ? (
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Label">
            {reasons.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={reason === item}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm ${reason === item ? "bg-accent text-on-accent" : "border border-line"}`}
                onClick={() => setReason(item)}
              >
                {item}
              </button>
            ))}
          </div>
        ) : null}
        <label className="mt-3 flex flex-col gap-1 text-sm">
          Link, optional
          <input name="link" inputMode="url" className="rounded-lg border border-line bg-card px-3 py-2" />
        </label>
        {error ? <p className="mt-3 text-sm text-accent-warm">{error}</p> : null}
        <button
          type="submit"
          disabled={pending}
          className="mt-4 w-full cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
        >
          {pending ? "Adding..." : "Add"}
        </button>
      </form>
    </div>
  );
}
