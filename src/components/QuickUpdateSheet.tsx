"use client";

import { useState } from "react";
import { saveProcess } from "@/app/actions/journey";
import { addTouch, moveStage, updateRecord } from "@/app/actions/records";
import { DraftActions } from "@/components/DraftActions";
import { MovePipelineControl } from "@/components/MovePipeline";
import { StageChips } from "@/components/StageChips";
import { CLOSED_REASONS, LOST_REASONS, stagesFor, type TouchChannel } from "@/lib/constants";
import { torontoNoon } from "@/lib/dates";
import type { BoardCard } from "@/lib/board";
import type { PipelineUndo } from "@/lib/pipeline-move";
import { FRACTIONAL_CLOSED_STEPS, FRACTIONAL_PROGRESS_STEPS, OFFER_STEPS, PROGRESS_STEPS } from "@/lib/steps";

const OWN = "Write your own...";

export type NextAction = { name: string; stage: string; label: string; interview: boolean };

const CHANNELS: { label: string; value: TouchChannel; summary: string }[] = [
  { label: "Email", value: "email", summary: "Email" },
  { label: "Call", value: "call", summary: "Call" },
  { label: "LinkedIn", value: "linkedin", summary: "LinkedIn" },
  { label: "Interview", value: "meeting", summary: "Interview" },
];

export function QuickUpdateSheet({
  card,
  actions,
  onClose,
  onSaved,
  onMoved,
}: {
  card: BoardCard;
  actions: NextAction[];
  onClose: () => void;
  onSaved: (next: BoardCard) => void;
  onMoved: (next: BoardCard, undo: PipelineUndo) => void;
}) {
  const stages = stagesFor(card.pipeline);
  const [stage, setStage] = useState(card.stage);
  const [label, setLabel] = useState(initialLabel(card));
  const [channel, setChannel] = useState<TouchChannel | null>(null);
  const [line, setLine] = useState("");
  const [nextStep, setNextStep] = useState(card.nextStep ?? "");
  const [own, setOwn] = useState(false);
  const [list, setList] = useState(actions);
  const [nextDate, setNextDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const labels = labelsFor(card.pipeline, stage);
  const title = card.company || card.name;

  function chooseStage(next: string) {
    setStage(next);
    const options = labelsFor(card.pipeline, next);
    setLabel(options.includes(label) ? label : (options[0] ?? ""));
  }

  function chooseAction(name: string) {
    if (name === OWN) {
      setOwn(true);
      if (list.some((item) => item.name === nextStep)) setNextStep("");
      return;
    }
    setOwn(false);
    setNextStep(name);
    const action = list.find((item) => item.name === name);
    if (!action) return;
    setStage(action.stage);
    const options = labelsFor(card.pipeline, action.stage);
    setLabel(action.label && options.includes(action.label) ? action.label : action.label || options[0] || "");
  }

  async function addToList() {
    const name = nextStep.trim();
    if (!name || list.some((item) => item.name === name)) return;
    const next = [...list, { name, stage, label, interview: false }];
    setPending(true);
    setError(null);
    try {
      await saveProcess(card.pipeline, next);
      setList(next);
      setOwn(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't add that action.");
    } finally {
      setPending(false);
    }
  }

  async function theyReplied() {
    const nextStage = "In progress";
    const nextLabel =
      card.stage === "In progress" && card.step
        ? card.step
        : card.pipeline === "job"
          ? "Screening"
          : "Intro call";
    await run({
      stage: nextStage,
      label: nextLabel,
      channel: "email",
      summary: line.trim() || "They replied",
      direction: "in",
      nextStep,
      nextDate,
    });
  }

  async function onSubmit() {
    const chosen = CHANNELS.find((item) => item.value === channel);
    await run({
      stage,
      label,
      channel,
      summary: line.trim() || chosen?.summary || "",
      nextStep,
      nextDate,
    });
  }

  async function run(input: {
    stage: string;
    label: string;
    channel: TouchChannel | null;
    summary: string;
    direction?: "in" | "out";
    nextStep: string;
    nextDate: string;
  }) {
    setError(null);
    setPending(true);
    const reason = input.stage === "Discarded" || input.stage === "Lost" ? input.label : null;
    const step = reason ? null : input.label || null;
    try {
      if (input.stage !== card.stage || (step ?? null) !== (card.step ?? null) || (reason ?? null) !== (card.closedReason ?? null)) {
        await moveStage({ id: card.id, stage: input.stage, step, closedReason: reason, note: null });
      }
      let lastTouchDate = card.lastTouchDate;
      if (input.channel && input.summary) {
        const date = new Date();
        await addTouch({
          recordId: card.id,
          date: date.toISOString(),
          channel: input.channel,
          summary: input.summary,
          direction: input.direction,
        });
        lastTouchDate = date.toISOString();
      }
      const trimmedStep = input.nextStep.trim();
      const dateValue = input.nextDate ? torontoNoon(input.nextDate).toISOString() : card.nextStepDate;
      if (trimmedStep !== (card.nextStep ?? "") || (input.nextDate && dateValue !== card.nextStepDate)) {
        await updateRecord({
          id: card.id,
          nextStep: trimmedStep || null,
          nextStepDate: input.nextDate ? torontoNoon(input.nextDate) : undefined,
        });
      }
      onSaved({
        ...card,
        stage: input.stage,
        step,
        closedReason: reason,
        lastTouchDate,
        nextStep: trimmedStep || card.nextStep,
        nextStepDate: input.nextDate ? dateValue : card.nextStepDate,
        updatedAt: new Date().toISOString(),
      });
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't update that card.");
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-3">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-update-title"
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-lg border border-line bg-card p-4 shadow-paper"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="quick-update-title" className="text-lg font-semibold">
            {title}
          </h2>
          <button type="button" className="cursor-pointer text-sm text-ink-muted" onClick={onClose}>
            Close
          </button>
        </div>
        <MovePipelineControl card={card} onMoved={onMoved} />
        <button
          type="button"
          disabled={pending}
          className="mt-4 w-full cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
          onClick={() => void theyReplied()}
        >
          They replied
        </button>
        <p className="mt-1 text-xs text-ink-muted">Moves the card to In progress and logs the reply.</p>
        <div className="mt-4 flex flex-col gap-1 text-sm">
          Stage
          <StageChips stages={stages} value={stage} onChange={chooseStage} />
        </div>
        {labels.length ? (
          <label className="mt-3 flex flex-col gap-1 text-sm">
            Label
            <select className="rounded-lg border border-line bg-card px-3 py-2" value={label} onChange={(event) => setLabel(event.target.value)}>
              {labels.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Touch">
          {CHANNELS.map((item) => (
            <button
              key={item.label}
              type="button"
              aria-pressed={channel === item.value}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm ${channel === item.value ? "bg-accent text-on-accent" : "border border-line"}`}
              onClick={() => setChannel(channel === item.value ? null : item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <label className="mt-3 flex flex-col gap-1 text-sm">
          Note
          <input
            value={line}
            onChange={(event) => setLine(event.target.value)}
            className="rounded-lg border border-line bg-card px-3 py-2"
            placeholder="One line"
          />
        </label>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm">
            Next step
            <select
              aria-label="Next step"
              className="rounded-lg border border-line bg-card px-3 py-2"
              value={own ? OWN : nextStep}
              onChange={(event) => chooseAction(event.target.value)}
            >
              <option value="">None</option>
              {list.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
              {nextStep && !list.some((item) => item.name === nextStep) ? <option value={nextStep}>{nextStep}</option> : null}
              <option value={OWN}>{OWN}</option>
            </select>
            {own ? (
              <span className="mt-1 flex flex-col gap-1">
                <input
                  aria-label="Your own next step"
                  value={nextStep}
                  onChange={(event) => setNextStep(event.target.value)}
                  className="rounded-lg border border-line bg-card px-3 py-2"
                />
                <button type="button" className="cursor-pointer self-start text-xs text-accent" disabled={pending || !nextStep.trim()} onClick={() => void addToList()}>
                  Add to the list
                </button>
              </span>
            ) : null}
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Date
            <input type="date" value={nextDate} onChange={(event) => setNextDate(event.target.value)} className="rounded-lg border border-line bg-card px-3 py-2" />
          </label>
        </div>
        <div className="mt-4">
          <DraftActions recordId={card.id} company={title} nextStep={nextStep || null} />
        </div>
        {error ? <p className="mt-3 text-sm text-accent-warm">{error}</p> : null}
        <button
          type="button"
          disabled={pending}
          className="mt-4 w-full cursor-pointer rounded-lg border border-line px-4 py-2 text-sm font-semibold disabled:opacity-60"
          onClick={() => void onSubmit()}
        >
          {pending ? "Saving..." : "Save"}
        </button>
      </div>
    </div>
  );
}

function labelsFor(pipeline: BoardCard["pipeline"], stage: string): string[] {
  if (pipeline === "job" && stage === "In progress") return [...PROGRESS_STEPS];
  if (pipeline === "job" && stage === "Offer") return [...OFFER_STEPS];
  if (pipeline === "job" && stage === "Discarded") return [...CLOSED_REASONS];
  if (pipeline === "fractional" && stage === "In progress") return [...FRACTIONAL_PROGRESS_STEPS];
  if (pipeline === "fractional" && stage === "Closed") return [...FRACTIONAL_CLOSED_STEPS];
  if (pipeline === "fractional" && stage === "Lost") return [...LOST_REASONS];
  return [];
}

function initialLabel(card: BoardCard): string {
  if (card.stage === "Discarded" || card.stage === "Lost") return card.closedReason ?? labelsFor(card.pipeline, card.stage)[0] ?? "";
  return card.step ?? labelsFor(card.pipeline, card.stage)[0] ?? "";
}
