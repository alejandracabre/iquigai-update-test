"use client";

import { useState } from "react";
import { movePipeline } from "@/app/actions/records";
import { usePipelineLabels, useSecondPipeline } from "@/components/PipelineProvider";
import { StageChips } from "@/components/StageChips";
import type { BoardCard } from "@/lib/board";
import {
  columnsFor,
  moveButtonLabel,
  otherPipeline,
  stepChoices,
  suggestPipelineMove,
  type PipelineUndo,
} from "@/lib/pipeline-move";
import { errorText } from "@/lib/error-text";

export function MovePipelineControl({
  card,
  onMoved,
  compact = false,
  open: controlledOpen,
  onOpenChange,
  onBeforeOpen,
  hideButton = false,
}: {
  card: BoardCard;
  onMoved: (next: BoardCard, undo: PipelineUndo) => void;
  compact?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onBeforeOpen?: () => boolean;
  hideButton?: boolean;
}) {
  const pipelineNames = usePipelineLabels();
  const second = useSecondPipeline();
  const destination = otherPipeline(card.pipeline);
  const suggested = suggestPipelineMove(card.pipeline, card.stage);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const [stage, setStage] = useState(suggested.stage);
  const [step, setStep] = useState(suggested.step ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const labels = stepChoices(destination, stage);

  function setOpen(next: boolean) {
    onOpenChange?.(next);
    if (controlledOpen === undefined) setUncontrolledOpen(next);
  }

  function reveal() {
    if (onBeforeOpen && !onBeforeOpen()) return;
    const next = suggestPipelineMove(card.pipeline, card.stage);
    setStage(next.stage);
    setStep(next.step ?? "");
    setError(null);
    setOpen(true);
  }

  function chooseStage(value: string) {
    setStage(value);
    const next = suggestPipelineMove(card.pipeline, card.stage);
    if (value === next.stage) {
      setStep(next.step ?? "");
      return;
    }
    setStep(stepChoices(destination, value)[0] ?? "");
  }

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const result = await movePipeline({ id: card.id, stage, step: step || null });
      onMoved(
        { ...card, pipeline: result.nextPipeline, stage: result.nextStage, step: result.nextStep },
        {
          id: result.id,
          touchId: result.touchId,
          pipeline: result.pipeline,
          stage: result.stage,
          step: result.step,
          stageEnteredAt: result.stageEnteredAt,
        },
      );
    } catch (caught) {
      setError(errorText(caught, "Couldn't move that card."));
      setPending(false);
    }
  }

  if (!second) return null;

  return (
    <div className={compact ? "relative" : undefined}>
      {!hideButton && (!open || compact) ? (
        <button
          type="button"
          className={
            compact
              ? "cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm font-semibold"
              : "mt-4 w-full cursor-pointer rounded-lg border border-line px-4 py-2 text-sm font-semibold"
          }
          onClick={() => (open ? setOpen(false) : reveal())}
        >
          {moveButtonLabel(card.pipeline, pipelineNames)}
        </button>
      ) : null}
      {open ? (
    <div className={`flex flex-col gap-3 ${compact ? "absolute right-0 top-full z-20 mt-2 w-64 rounded-lg border border-line bg-card p-3 shadow-paper" : "mt-4 rounded-lg border border-line p-3"}`}>
      <p className="text-sm font-semibold">{moveButtonLabel(card.pipeline, pipelineNames)}</p>
      <div className="flex flex-col gap-1 text-sm">
        Stage
        <StageChips stages={columnsFor(destination)} value={stage} onChange={chooseStage} />
      </div>
      {labels.length ? (
        <label className="flex flex-col gap-1 text-sm">
          Label
          <select className="rounded-lg border border-line bg-card px-3 py-2" value={step} onChange={(event) => setStep(event.target.value)}>
            {stage === suggested.stage && !suggested.step ? <option value="">None</option> : null}
            {labels.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {error ? <p className="text-sm text-accent-warm">{error}</p> : null}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          className="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
          onClick={() => void confirm()}
        >
          {pending ? "Moving..." : "Move"}
        </button>
        <button type="button" className="cursor-pointer rounded-lg border border-line px-4 py-2 text-sm" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </button>
      </div>
    </div>
      ) : null}
    </div>
  );
}
