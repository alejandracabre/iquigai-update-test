"use client";

import { useState } from "react";
import { savePipelineSettings } from "@/app/actions/pipelines";
import { errorText } from "@/lib/error-text";

export function PipelineSettingsForm({
  jobName,
  fractionalName,
  secondEnabled,
}: {
  jobName: string;
  fractionalName: string;
  secondEnabled: boolean;
}) {
  const [job, setJob] = useState(jobName);
  const [fractional, setFractional] = useState(fractionalName);
  const [second, setSecond] = useState(secondEnabled);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    setStatus(null);
    try {
      await savePipelineSettings({ jobName: job, fractionalName: fractional, secondEnabled: second });
      setStatus("Saved.");
    } catch (caught) {
      setStatus(errorText(caught, "Couldn't save the pipeline names."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 px-3 py-3">
      <label className="flex flex-col gap-1 text-sm">
        First pipeline
        <input
          value={job}
          aria-label="First pipeline"
          maxLength={60}
          className="rounded-lg border border-line bg-card px-3 py-2"
          onChange={(event) => setJob(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Second pipeline
        <input
          value={fractional}
          aria-label="Second pipeline"
          maxLength={60}
          className="rounded-lg border border-line bg-card px-3 py-2"
          onChange={(event) => setFractional(event.target.value)}
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={second} onChange={(event) => setSecond(event.target.checked)} />
        Use the second pipeline
      </label>
      <p className="text-sm text-ink-muted">Turning this off hides the second pipeline tab, its filters, its metrics, and its Today and Inbox items.</p>
      <button
        type="button"
        disabled={pending}
        className="w-fit cursor-pointer rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
        onClick={() => void save()}
      >
        Save
      </button>
      {status ? <p className="text-sm text-ink-muted">{status}</p> : null}
    </div>
  );
}
