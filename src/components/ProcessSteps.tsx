"use client";

import { useState } from "react";
import { saveProcess } from "@/app/actions/journey";
import { usePipelineLabels, useSecondPipeline } from "@/components/PipelineProvider";
import { stagesFor, type Pipeline } from "@/lib/constants";
import { errorText } from "@/lib/error-text";

const inputClass = "w-full rounded-lg border border-line bg-card px-2 py-1 text-sm";

type Draft = { name: string; stage: string; label: string; interview: boolean };

export function ProcessSteps({ job, fractional }: { job: Draft[]; fractional: Draft[] }) {
  const second = useSecondPipeline();
  return (
    <div className="flex flex-col gap-4 px-3 py-3">
      <PipelineEditor pipeline="job" initial={job} />
      {second ? <PipelineEditor pipeline="fractional" initial={fractional} /> : null}
    </div>
  );
}

function PipelineEditor({ pipeline, initial }: { pipeline: Pipeline; initial: Draft[] }) {
  const labels = usePipelineLabels();
  const [steps, setSteps] = useState(initial);
  const [drag, setDrag] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const stages = stagesFor(pipeline);

  function move(from: number, to: number) {
    if (to < 0 || to >= steps.length || from === to) return;
    const next = [...steps];
    const [row] = next.splice(from, 1);
    if (!row) return;
    next.splice(to, 0, row);
    setSteps(next);
  }

  async function save() {
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      await saveProcess(pipeline, steps);
      setSaved(true);
    } catch (caught) {
      setError(errorText(caught, "Couldn't save these steps."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{labels[pipeline]}</h3>
      <ol className="flex flex-col gap-2">
        {steps.map((step, index) => (
          <li
            key={`${pipeline}-${index}`}
            draggable
            onDragStart={() => setDrag(index)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={() => {
              if (drag !== null) move(drag, index);
              setDrag(null);
            }}
            className="flex flex-col gap-2 rounded-lg border border-line p-2 md:grid md:grid-cols-[1fr_8rem_8rem_auto] md:items-center"
          >
            <input
              aria-label="Step name"
              className={inputClass}
              value={step.name}
              onChange={(event) => update(index, { name: event.target.value })}
            />
            <select aria-label="Stage" className={inputClass} value={step.stage} onChange={(event) => update(index, { stage: event.target.value })}>
              {stages.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>
            <input
              aria-label="Label"
              className={inputClass}
              value={step.label}
              placeholder="Label"
              onChange={(event) => update(index, { label: event.target.value })}
            />
            <span className="flex items-center gap-2 text-xs text-ink-muted">
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={step.interview} onChange={(event) => update(index, { interview: event.target.checked })} />
                Interview
              </label>
              <button type="button" className="text-ink-muted" onClick={() => setSteps(steps.filter((_, item) => item !== index))}>
                Delete
              </button>
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm"
          onClick={() => setSteps([...steps, { name: "", stage: stages[0] ?? "Lead", label: "", interview: false }])}
        >
          + Add step
        </button>
        <button type="button" disabled={pending} className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent disabled:opacity-60" onClick={() => void save()}>
          {pending ? "Saving..." : "Save"}
        </button>
        {saved ? <span className="self-center text-sm text-accent">Saved</span> : null}
        {error ? <span className="self-center text-sm text-accent-warm">{error}</span> : null}
      </div>
    </div>
  );

  function update(index: number, patch: Partial<Draft>) {
    setSteps(steps.map((step, item) => (item === index ? { ...step, ...patch } : step)));
  }
}
