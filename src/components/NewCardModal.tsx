"use client";

import { useState } from "react";
import { createRecord } from "@/app/actions/records";
import {
  RECORD_TYPES,
  REMOTE_OPTIONS,
  SOURCES,
  STAGES,
  type Pipeline,
} from "@/lib/constants";
import { torontoNoon, torontoTodayInput } from "@/lib/dates";
import { errorText } from "@/lib/error-text";

const TYPE_LABELS: Record<(typeof RECORD_TYPES)[number], string> = {
  in_house: "In house",
  agency: "Agency",
  exec_search: "Exec search",
  client: "Client",
};

const SOURCE_LABELS: Record<(typeof SOURCES)[number], string> = {
  linkedin: "LinkedIn",
  gmail: "Gmail",
  referral: "Referral",
};

const REMOTE_LABELS: Record<(typeof REMOTE_OPTIONS)[number], string> = {
  yes: "Remote",
  hybrid: "Hybrid",
  onsite: "Onsite",
};

export function NewCardModal({ pipeline, onClose }: { pipeline: Pipeline; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const stage = STAGES[pipeline][0];

  async function onSubmit(formData: FormData) {
    setError(null);
    setPending(true);
    const today = torontoTodayInput();
    const nextStepDate = String(formData.get("nextStepDate") ?? "");
    const rate = String(formData.get("rateMonthly") ?? "").trim();
    try {
      await createRecord({
        pipeline,
        stage,
        name: String(formData.get("name") ?? ""),
        company: String(formData.get("company") ?? ""),
        role: String(formData.get("role") ?? ""),
        type: oneOf(formData.get("type"), RECORD_TYPES),
        source: oneOf(formData.get("source"), SOURCES),
        link: String(formData.get("link") ?? ""),
        remote: oneOf(formData.get("remote"), REMOTE_OPTIONS),
        comp: String(formData.get("comp") ?? ""),
        rateMonthly: pipeline === "fractional" && rate ? Number(rate) : null,
        nextStep: String(formData.get("nextStep") ?? ""),
        nextStepDate: nextStepDate ? torontoNoon(nextStepDate) : null,
        notes: String(formData.get("notes") ?? ""),
        firstContactDate: torontoNoon(today),
        lastTouchDate: torontoNoon(today),
      });
      onClose();
    } catch (caught) {
      setError(errorText(caught, "Couldn't create the card."));
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-card-title"
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-lg border border-line bg-card p-4 shadow-paper"
        action={onSubmit}
      >
        <h2 id="new-card-title" className="text-lg font-semibold">
          New card
        </h2>
        <p className="mt-1 text-sm text-ink-muted">Starts in {stage}.</p>
        <div className="mt-4 flex flex-col gap-3 text-sm">
          <Field label="Name" name="name" required />
          <Field label="Company" name="company" />
          <Field label="Role" name="role" />
          <SelectField label="Type" name="type" options={RECORD_TYPES.map((value) => [value, TYPE_LABELS[value]])} />
          <SelectField label="Source" name="source" options={SOURCES.map((value) => [value, SOURCE_LABELS[value]])} />
          <Field label="Link" name="link" />
          <SelectField
            label="Remote"
            name="remote"
            options={REMOTE_OPTIONS.map((value) => [value, REMOTE_LABELS[value]])}
          />
          <Field label="Comp" name="comp" />
          {pipeline === "fractional" ? (
            <Field label="Monthly rate" name="rateMonthly" type="number" />
          ) : null}
          <Field label="Next step" name="nextStep" />
          <Field label="Next step date" name="nextStepDate" type="date" />
          <label className="flex flex-col gap-1">
            Notes
            <textarea name="notes" rows={3} className="rounded-lg border border-line bg-card px-2 py-1.5" />
          </label>
        </div>
        {error ? <p className="mt-3 text-sm text-accent-warm">{error}</p> : null}
        <div className="mt-4 flex gap-2">
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
          >
            {pending ? "Saving..." : "Save"}
          </button>
          <button type="button" className="rounded-full px-4 py-2 text-sm" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

function oneOf<T extends string>(value: FormDataEntryValue | null, allowed: readonly T[]): T | null {
  const text = String(value ?? "");
  return (allowed as readonly string[]).includes(text) ? (text as T) : null;
}

function Field({
  label,
  name,
  type = "text",
  required = false,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      {label}
      <input
        name={name}
        type={type}
        required={required}
        className="rounded-lg border border-line bg-card px-2 py-1.5"
      />
    </label>
  );
}

function SelectField({
  label,
  name,
  options,
}: {
  label: string;
  name: string;
  options: [string, string][];
}) {
  return (
    <label className="flex flex-col gap-1">
      {label}
      <select name={name} defaultValue="" className="rounded-lg border border-line bg-card px-2 py-1.5">
        <option value="">None</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
