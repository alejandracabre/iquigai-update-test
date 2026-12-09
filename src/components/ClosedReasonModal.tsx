"use client";

import { useState } from "react";
import { CLOSED_REASONS, LOST_REASONS, type ClosedReason, type LostReason } from "@/lib/constants";
import { FRACTIONAL_CLOSED_STEPS, FRACTIONAL_PROGRESS_STEPS, OFFER_STEPS, PROGRESS_STEPS } from "@/lib/steps";

export type StagePrompt =
  | { kind: "progress"; step: (typeof PROGRESS_STEPS)[number] }
  | { kind: "offer"; step: (typeof OFFER_STEPS)[number] }
  | { kind: "discard"; reason: ClosedReason; note: string }
  | { kind: "fractional-progress"; step: (typeof FRACTIONAL_PROGRESS_STEPS)[number] }
  | { kind: "fractional-closed"; step: (typeof FRACTIONAL_CLOSED_STEPS)[number] | null }
  | { kind: "fractional-lost"; reason: LostReason | null; note: string };

const TITLES: Record<StagePrompt["kind"], string> = {
  progress: "Which step?",
  offer: "Where is the offer?",
  discard: "Why is this discarded?",
  "fractional-progress": "Which step?",
  "fractional-closed": "Any label?",
  "fractional-lost": "Why was it lost?",
};

export function ClosedReasonModal({
  name,
  kind,
  onConfirm,
  onCancel,
}: {
  name: string;
  kind: StagePrompt["kind"];
  onConfirm: (choice: StagePrompt) => void;
  onCancel: () => void;
}) {
  const [step, setStep] = useState("Screening");
  const [note, setNote] = useState("");
  const stepOptions =
    kind === "offer"
      ? OFFER_STEPS
      : kind === "fractional-progress"
        ? FRACTIONAL_PROGRESS_STEPS
        : kind === "fractional-closed"
          ? FRACTIONAL_CLOSED_STEPS
          : PROGRESS_STEPS;
  const reasonMode = kind === "discard" || kind === "fractional-lost";
  const reasons = kind === "fractional-lost" ? LOST_REASONS : CLOSED_REASONS;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="stage-prompt-title"
        className="w-full max-w-sm rounded-lg border border-line bg-card p-4 shadow-paper"
      >
        <h2 id="stage-prompt-title" className="text-lg font-semibold">
          {TITLES[kind]}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">{name}</p>
        {reasonMode ? (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {reasons.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  className="rounded-lg border border-line px-3 py-2 text-sm hover:border-accent"
                  onClick={() => {
                    if (kind === "fractional-lost") onConfirm({ kind, reason: reason as LostReason, note });
                    else onConfirm({ kind: "discard", reason: reason as ClosedReason, note });
                  }}
                >
                  {reason}
                </button>
              ))}
            </div>
            {kind === "fractional-lost" ? (
              <button
                type="button"
                className="mt-2 w-full rounded-lg border border-line px-3 py-2 text-sm hover:border-accent"
                onClick={() => onConfirm({ kind, reason: null, note })}
              >
                No reason
              </button>
            ) : null}
            <label className="mt-3 flex flex-col gap-1 text-sm">
              Note, optional
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={2}
                className="rounded-lg border border-line bg-card px-2 py-1.5"
              />
            </label>
          </>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2">
            {stepOptions.map((option) => (
              <button
                key={option}
                type="button"
                className={`rounded-lg border px-3 py-2 text-sm ${
                  step === option ? "border-accent bg-accent text-on-accent" : "border-line"
                }`}
                onClick={() => setStep(option)}
              >
                {option}
              </button>
            ))}
            {kind === "fractional-closed" ? (
              <button
                type="button"
                className={`rounded-lg border px-3 py-2 text-sm ${step === "" ? "border-accent bg-accent text-on-accent" : "border-line"}`}
                onClick={() => setStep("")}
              >
                No label
              </button>
            ) : null}
          </div>
        )}
        <div className="mt-3 flex gap-2">
          {reasonMode ? null : (
            <button
              type="button"
              className="flex-1 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover"
              onClick={() => onConfirm(choiceFrom(kind, step))}
            >
              Move
            </button>
          )}
          <button type="button" className="flex-1 rounded-lg px-3 py-2 text-sm text-ink-muted hover:text-accent" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function choiceFrom(kind: StagePrompt["kind"], step: string): StagePrompt {
  if (kind === "offer") {
    const value = (OFFER_STEPS as readonly string[]).includes(step) ? step : "Offer received";
    return { kind, step: value as (typeof OFFER_STEPS)[number] };
  }
  if (kind === "fractional-progress") {
    const value = (FRACTIONAL_PROGRESS_STEPS as readonly string[]).includes(step) ? step : "Intro call";
    return { kind, step: value as (typeof FRACTIONAL_PROGRESS_STEPS)[number] };
  }
  if (kind === "fractional-closed") {
    const value = (FRACTIONAL_CLOSED_STEPS as readonly string[]).includes(step) ? step : null;
    return { kind, step: value as (typeof FRACTIONAL_CLOSED_STEPS)[number] | null };
  }
  if (kind === "discard" || kind === "fractional-lost") {
    return kind === "discard"
      ? { kind, reason: "Rejected", note: "" }
      : { kind, reason: null, note: "" };
  }
  const value = (PROGRESS_STEPS as readonly string[]).includes(step) ? step : "Screening";
  return { kind: "progress", step: value as (typeof PROGRESS_STEPS)[number] };
}
