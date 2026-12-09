"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveFollowUpRule, setFollowUpRuleActive } from "@/app/actions/follow-ups";
import { connectionButtonClass } from "@/components/ConnectionTest";
import { usePipelineLabels, useSecondPipeline } from "@/components/PipelineProvider";
import { PIPELINES, STAGES, type Pipeline } from "@/lib/constants";
import { BASED_ON, BASED_ON_LABELS, GUARD_LABELS, GUARDS, type BasedOn } from "@/lib/follow-ups";
import { errorText } from "@/lib/error-text";

export type RuleRow = {
  id: string;
  pipeline: string;
  stage: string;
  step: string | null;
  basedOn: string;
  days: number;
  message: string;
  guard: string | null;
  active: boolean;
};

const empty: RuleRow = {
  id: "",
  pipeline: "job",
  stage: "Applied",
  step: null,
  basedOn: "stage_entered",
  days: 7,
  message: "",
  guard: "no_reply",
  active: true,
};

export function FollowUpRules({ rules }: { rules: RuleRow[] }) {
  const second = useSecondPipeline();
  const shown = second ? rules : rules.filter((rule) => rule.pipeline !== "fractional");
  const [adding, setAdding] = useState(false);
  return (
    <div>
      {shown.map((rule) => (
        <RuleEditor key={rule.id} rule={rule} />
      ))}
      {adding ? (
        <RuleEditor rule={empty} onDone={() => setAdding(false)} />
      ) : (
        <button type="button" className="flex h-10 w-full cursor-pointer items-center px-3 text-left text-[13px] text-accent" style={{ height: 40 }} onClick={() => setAdding(true)}>
          + Add rule
        </button>
      )}
    </div>
  );
}

function RuleEditor({ rule, onDone }: { rule: RuleRow; onDone?: () => void }) {
  const router = useRouter();
  const labels = usePipelineLabels();
  const second = useSecondPipeline();
  const choices = second ? PIPELINES : PIPELINES.filter((item) => item === "job");
  const [open, setOpen] = useState(rule.id === "");
  const [pipeline, setPipeline] = useState<Pipeline>(rule.pipeline === "fractional" ? "fractional" : "job");
  const [stage, setStage] = useState(rule.stage);
  const [active, setActive] = useState(rule.active);
  const [activeFrom, setActiveFrom] = useState(rule.active);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const stages = [...STAGES[pipeline]];
  const creating = rule.id === "";
  if (rule.active !== activeFrom) {
    setActiveFrom(rule.active);
    setActive(rule.active);
  }

  function choosePipeline(next: string) {
    const value: Pipeline = next === "fractional" ? "fractional" : "job";
    const list = [...STAGES[value]];
    setPipeline(value);
    setStage((current) => (list.some((item) => item === current) ? current : (list[0] ?? "Lead")));
  }

  async function onSubmit(formData: FormData) {
    setError(null);
    setPending(true);
    const guard = String(formData.get("guard") ?? "");
    try {
      await saveFollowUpRule({
        id: creating ? undefined : rule.id,
        pipeline,
        stage,
        step: String(formData.get("step") ?? ""),
        basedOn: String(formData.get("basedOn") ?? rule.basedOn),
        days: Number(formData.get("days")),
        message: String(formData.get("message") ?? ""),
        guard: guard === "no_reply" || guard === "no_answer" ? guard : null,
        active,
      });
      if (creating) onDone?.();
      setOpen(false);
      router.refresh();
    } catch (caught) {
      setError(errorText(caught, "Couldn't save that rule."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="border-b border-line">
      {creating ? null : (
        <div className="flex h-10 items-center gap-2 px-3" style={{ height: 40 }}>
          <button type="button" className="min-w-0 flex-1 cursor-pointer truncate text-left text-[13px]" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
            <span className={rule.active ? "text-ink" : "text-ink-muted"}>{ruleLine(rule, labels)}</span>
          </button>
          <button
            type="button"
            aria-pressed={rule.active}
            className={`inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full px-2 text-[13px] ${
              rule.active ? "bg-accent text-on-accent" : "border border-line text-ink-muted"
            }`}
            style={{ height: 28 }}
            onClick={() => void setFollowUpRuleActive(rule.id, !rule.active).then(() => router.refresh())}
          >
            {rule.active ? "On" : "Off"}
          </button>
        </div>
      )}
      {open ? (
        <form action={onSubmit} className="flex flex-col gap-2 px-3 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <select name="pipeline" value={pipeline} aria-label="Pipeline" className={field} onChange={(event) => choosePipeline(event.target.value)}>
              {choices.map((item) => (
                <option key={item} value={item}>
                  {labels[item]}
                </option>
              ))}
            </select>
            <select name="stage" value={stages.find((item) => item === stage) ?? stages[0]} aria-label="Stage" className={field} onChange={(event) => setStage(event.target.value)}>
              {stages.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <input name="step" defaultValue={rule.step ?? ""} placeholder="Any step" aria-label="Step" className={`${field} w-28`} />
            <select name="basedOn" defaultValue={rule.basedOn} aria-label="Based on" className={field}>
              {BASED_ON.map((item) => (
                <option key={item} value={item}>
                  {BASED_ON_LABELS[item]}
                </option>
              ))}
            </select>
            <input name="days" type="number" min={0} max={365} defaultValue={rule.days} aria-label="Days" className={`${field} w-16`} />
            <select name="guard" defaultValue={rule.guard ?? "always"} aria-label="Only if" className={field}>
              <option value="always">{GUARD_LABELS.always}</option>
              {GUARDS.map((item) => (
                <option key={item} value={item}>
                  {GUARD_LABELS[item]}
                </option>
              ))}
            </select>
          </div>
          <label className="flex flex-col gap-1 text-[13px] text-ink-muted">
            Message
            <input name="message" defaultValue={rule.message} placeholder={creating ? "Why it is due" : ""} required className={`${field} w-full`} />
          </label>
          {error ? <p className="text-[13px] text-[#b33a3a]">{error}</p> : null}
          <div className="flex items-center gap-2">
            <button type="submit" disabled={pending} className="inline-flex h-7 cursor-pointer items-center rounded-md bg-accent px-2 text-[13px] font-semibold text-on-accent disabled:opacity-60">
              {pending ? "Saving" : creating ? "Add" : "Save"}
            </button>
            {creating ? (
              <button type="button" className={connectionButtonClass} onClick={() => onDone?.()}>
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      ) : null}
    </div>
  );
}

function ruleLine(rule: RuleRow, labels: Record<Pipeline, string>): string {
  const pipeline = labels[rule.pipeline === "fractional" ? "fractional" : "job"];
  const step = rule.step ? `${rule.step} · ` : "";
  const guard = rule.guard === "no_reply" || rule.guard === "no_answer" ? GUARD_LABELS[rule.guard] : GUARD_LABELS.always;
  return `${pipeline} · ${rule.stage} · ${step}${rule.days} ${rule.days === 1 ? "day" : "days"} ${afterPhrase(rule.basedOn)} · ${guard}`;
}

function afterPhrase(basedOn: string): string {
  const phrases: Record<BasedOn, string> = {
    last_out: "after my last message",
    last_in: "after their last message",
    stage_entered: "after entering this stage",
    interview: "after each interview",
    next_step: "after the date I set",
  };
  return basedOn in phrases ? phrases[basedOn as BasedOn] : "after the date I set";
}

const field = "h-7 rounded-md border border-line bg-card px-2 text-[13px]";
