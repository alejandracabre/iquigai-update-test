import { isInactiveRecord, type Pipeline } from "@/lib/constants";
import { FURTHEST_STEPS } from "@/lib/steps";

export const STALE_LEAD_NEXT = "Find the PM lead or an open role";

export const CLOSE_OUTCOMES = [
  "Rejected",
  "Ghosted",
  "No response",
  "Withdrew",
  "Role closed",
  "Declined offer",
  "Accepted",
] as const;
export type CloseOutcome = (typeof CLOSE_OUTCOMES)[number];

export const ACTIVITY_TYPES = ["Email", "Call", "LinkedIn", "Interview", "Note"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export type TemplateStep = {
  id: string;
  position: number;
  name: string;
  stage: string;
  label: string;
  furthest: string;
  interview: boolean;
};

export type StepStatus = "done" | "open" | "skipped";

export type JourneyStepState = {
  id: string;
  templateId: string | null;
  position: number;
  name: string;
  stage: string;
  label: string;
  furthest: string;
  interview: boolean;
  custom: boolean;
  status: StepStatus;
  doneAt: Date | null;
  plannedAt: Date | null;
  note: string | null;
  interviewer: string | null;
  questions: string | null;
  prep: string | null;
  roundId: string | null;
  current: boolean;
};

export type CardJourney = {
  pipeline: string;
  stage: string;
  step: string | null;
  furthestStep: string | null;
  closedReason: string | null;
  nextStep: string | null;
};

export type JourneyTouch = {
  date: Date;
  channel: string;
  summary: string;
};

export type TileLine = {
  kind: "step" | "touch" | "plan" | "follow";
  icon: string;
  text: string;
  at: Date | null;
  tone: "muted" | "plan" | "due" | "overdue";
};

const JOB_STEPS: Array<Omit<TemplateStep, "id" | "position">> = [
  { name: "Research company", stage: "Lead", label: "", furthest: "", interview: false },
  { name: "Networking", stage: "Lead", label: "", furthest: "", interview: false },
  { name: "Send application", stage: "Applied", label: "", furthest: "Applied", interview: false },
  { name: "Follow up", stage: "Applied", label: "", furthest: "", interview: false },
  { name: "Recruiter screen", stage: "In progress", label: "Screening", furthest: "Screening", interview: true },
  { name: "Prepare hiring manager interview", stage: "In progress", label: "Hiring manager", furthest: "Hiring manager", interview: false },
  { name: "Hiring manager interview", stage: "In progress", label: "Hiring manager", furthest: "Hiring manager", interview: true },
  { name: "Prepare take home", stage: "In progress", label: "Take home", furthest: "Take home", interview: false },
  { name: "Present take home", stage: "In progress", label: "Take home", furthest: "Take home", interview: true },
  { name: "Panel", stage: "In progress", label: "Panel", furthest: "Panel", interview: true },
  { name: "Final round", stage: "In progress", label: "Final round", furthest: "Final round", interview: true },
  { name: "Culture fit", stage: "In progress", label: "", furthest: "", interview: false },
  { name: "Thank-you note", stage: "In progress", label: "", furthest: "", interview: false },
  { name: "References", stage: "In progress", label: "", furthest: "", interview: false },
  { name: "Negotiate offer", stage: "Offer", label: "", furthest: "", interview: false },
  { name: "Decide", stage: "Offer", label: "", furthest: "", interview: false },
];

const FRACTIONAL_STEPS: Array<Omit<TemplateStep, "id" | "position">> = [
  { name: "Research company", stage: "Lead", label: "", furthest: "", interview: false },
  { name: "Networking", stage: "Lead", label: "", furthest: "", interview: false },
  { name: "Send intro email", stage: "Contacted", label: "", furthest: "", interview: false },
  { name: "Follow up", stage: "Contacted", label: "", furthest: "", interview: false },
  { name: "Intro call", stage: "In progress", label: "Intro call", furthest: "", interview: true },
  { name: "Prepare proposal", stage: "In progress", label: "Proposal", furthest: "", interview: false },
  { name: "Send proposal", stage: "In progress", label: "Proposal", furthest: "", interview: false },
  { name: "Fee negotiation", stage: "In progress", label: "Fee negotiation", furthest: "", interview: false },
  { name: "Contract signed", stage: "Closed", label: "", furthest: "", interview: false },
];

export function defaultTemplate(pipeline: string): TemplateStep[] {
  const source = pipeline === "fractional" ? FRACTIONAL_STEPS : JOB_STEPS;
  return source.map((step, position) => ({
    ...step,
    id: `default:${pipeline}:${position}`,
    position,
  }));
}

export function furthestFor(stage: string, label: string, name: string): string {
  if ((FURTHEST_STEPS as readonly string[]).includes(label)) return label;
  if (stage === "Applied") return "Applied";
  if ((FURTHEST_STEPS as readonly string[]).includes(name)) return name;
  return "";
}

export function isCloseOutcome(value: string): value is CloseOutcome {
  return (CLOSE_OUTCOMES as readonly string[]).includes(value);
}

export function shouldClearLeadNext(card: { stage: string; nextStep: string | null }): boolean {
  return card.stage === "Lead" && (card.nextStep ?? "").trim() === STALE_LEAD_NEXT;
}

export function closeDestination(pipeline: string, outcome: CloseOutcome): { stage: string; step: string | null; closedReason: string | null } {
  if (outcome === "Accepted") {
    return pipeline === "fractional"
      ? { stage: "Closed", step: null, closedReason: null }
      : { stage: "Offer", step: "Accepted", closedReason: null };
  }
  if (pipeline === "fractional") return { stage: "Lost", step: null, closedReason: outcome };
  return { stage: "Discarded", step: null, closedReason: outcome };
}

export function channelForStep(step: { name: string; interview: boolean }): "email" | "call" | "linkedin" | "meeting" | "other" {
  const name = step.name.toLowerCase();
  if (name.includes("email")) return "email";
  if (name.includes("call")) return "call";
  if (name.includes("linkedin")) return "linkedin";
  if (step.interview) return "meeting";
  return "other";
}

export function channelForActivity(type: ActivityType): "email" | "call" | "linkedin" | "meeting" | "other" {
  if (type === "Email") return "email";
  if (type === "Call") return "call";
  if (type === "LinkedIn") return "linkedin";
  if (type === "Interview") return "meeting";
  return "other";
}

export function roundTypeForName(name: string): "recruiter" | "hiring_manager" | "case" | "panel" | "other" {
  const text = name.toLowerCase();
  if (text.includes("hiring")) return "hiring_manager";
  if (text.includes("case")) return "case";
  if (text.includes("final")) return "panel";
  if (text.includes("call") || text.includes("screen")) return "recruiter";
  return "other";
}

export function presentSteps(template: TemplateStep[], stored: JourneyStepState[], card: CardJourney): JourneyStepState[] {
  const base = stored.length ? mergeStored(template, stored) : deriveSteps(template, card);
  return markCurrent(base, !isInactiveRecord(card.stage, card.step));
}

export function deriveSteps(template: TemplateStep[], card: CardJourney): JourneyStepState[] {
  const doneThrough = doneThroughIndex(template, card);
  return template.map((step, index) => blankStep(step, index <= doneThrough ? "done" : "open"));
}

export function mergeStored(template: TemplateStep[], stored: JourneyStepState[]): JourneyStepState[] {
  const byTemplate = new Map(stored.filter((step) => step.templateId).map((step) => [step.templateId as string, step]));
  const byName = new Map<string, JourneyStepState>();
  for (const step of stored) {
    const chosen = preferStep(byName.get(stepKey(step.name)), step);
    if (chosen) byName.set(stepKey(step.name), chosen);
  }
  const used = new Set<string>();
  const merged = template.map((step) => {
    const byId = step.id ? byTemplate.get(step.id) : undefined;
    const named = byName.get(stepKey(step.name));
    const namedFree = named && !used.has(named.id) ? named : undefined;
    const existing = byId && byId.status !== "open" ? byId : preferStep(byId, namedFree);
    if (!existing) return blankStep(step, "open");
    if (existing.id) used.add(existing.id);
    if (existing.status === "open") {
      return { ...existing, name: step.name, stage: step.stage, label: step.label, furthest: step.furthest, interview: step.interview };
    }
    return existing;
  });
  const templateIds = new Set(template.map((step) => step.id));
  const extras = stored
    .filter((step) => {
      if (step.id && used.has(step.id)) return false;
      if (!step.custom && merged.some((item) => stepKey(item.name) === stepKey(step.name))) return false;
      return step.custom || (step.templateId != null && !templateIds.has(step.templateId) && step.status !== "open");
    })
    .sort((a, b) => a.position - b.position);
  for (const extra of extras) {
    const at = Math.min(Math.max(extra.position, 0), merged.length);
    merged.splice(at, 0, extra);
  }
  return merged.map((step, position) => ({ ...step, position, current: false }));
}

const FROZEN_STAGES = new Set(["Discarded", "Lost", "Closed", "Offer"]);

const STAGE_ORDER: Record<string, readonly string[]> = {
  job: ["Lead", "Applied", "In progress", "Offer"],
  fractional: ["Lead", "Contacted", "In progress", "Closed"],
};

export function forwardStage(pipeline: string, current: string, target: string): string {
  if (FROZEN_STAGES.has(current)) return current;
  const order = STAGE_ORDER[pipeline] ?? STAGE_ORDER.job;
  const now = order.indexOf(current);
  const next = order.indexOf(target);
  if (now < 0 || next < 0 || next <= now) return current;
  return target;
}

// The saved fields of one journey step, as moved between pipelines.
export type StepRow = {
  templateId: string | null;
  name: string;
  stage: string;
  label: string;
  furthest: string;
  interview: boolean;
  custom: boolean;
  status: string;
  doneAt: Date | null;
  plannedAt: Date | null;
  note: string | null;
  interviewer: string | null;
  questions: string | null;
  prep: string | null;
  roundId: string | null;
  position: number;
};

// A pipeline move: the new pipeline's steps, keeping the progress of steps
// with the same name (done, skipped, dates and notes). Custom steps stay.
// Nothing that was done is reset.
export function remapSteps(rows: StepRow[], template: TemplateStep[]): StepRow[] {
  const byName = new Map<string, StepRow>();
  for (const row of rows) {
    if (row.custom) continue;
    const key = stepKey(row.name);
    const known = byName.get(key);
    if (!known || (known.status === "open" && row.status !== "open")) byName.set(key, row);
  }
  const mapped: StepRow[] = template.map((step) => {
    const old = byName.get(stepKey(step.name));
    return {
      templateId: step.id,
      name: step.name,
      stage: step.stage,
      label: step.label,
      furthest: step.furthest,
      interview: step.interview,
      custom: false,
      status: old?.status ?? "open",
      doneAt: old?.doneAt ?? null,
      plannedAt: old?.plannedAt ?? null,
      note: old?.note ?? null,
      interviewer: old?.interviewer ?? null,
      questions: old?.questions ?? null,
      prep: old?.prep ?? null,
      roundId: old?.roundId ?? null,
      position: step.position,
    };
  });
  for (const custom of rows.filter((row) => row.custom).sort((a, b) => a.position - b.position)) {
    mapped.splice(Math.min(Math.max(custom.position, 0), mapped.length), 0, { ...custom });
  }
  return mapped.map((row, position) => ({ ...row, position }));
}

// Stages whose first step happened just by entering the stage: a job card in
// Applied has sent the application, a fractional card in In progress has had
// the intro call. In any other stage the first step is still to do (an Offer
// card has not negotiated yet).
const ENTRY_STEP_DONE: Record<Pipeline, readonly string[]> = {
  job: ["Applied"],
  fractional: ["In progress"],
};

export function entryStepDone(pipeline: string, stage: string): boolean {
  return ENTRY_STEP_DONE[pipeline === "fractional" ? "fractional" : "job"].includes(stage);
}

// Steps a stage move ticks: every open, non-custom step of the earlier
// stages, plus the first step of the new stage when entering it means it
// happened. Custom steps are never ticked.
export function stepsToTick<T extends { name: string; status: string; custom: boolean }>(
  template: TemplateStep[],
  pipeline: string,
  stage: string,
  rows: T[],
): T[] {
  const cutoff = tickThroughIndex(template, pipeline, stage);
  if (cutoff < 0) return [];
  const through = new Set(template.slice(0, cutoff + 1).map((step) => stepKey(step.name)));
  return rows.filter((row) => !row.custom && row.status === "open" && through.has(stepKey(row.name)));
}

// The last template step a stage move ticks, or -1 for none.
export function tickThroughIndex(template: TemplateStep[], pipeline: string, stage: string): number {
  if (stage === "Lead" || stage === "Discarded" || stage === "Lost") return -1;
  const first = template.findIndex((step) => step.stage === stage);
  if (first < 0) return -1;
  return entryStepDone(pipeline, stage) ? first : first - 1;
}

// Saved steps that still belong to the other pipeline: a pipeline move made
// before the steps were rebuilt on a move. A step counts when its stage is not
// a stage of this pipeline's template, or it was made from the other
// pipeline's template.
export function isForeignJourney(
  pipeline: string,
  rows: { stage: string; custom: boolean; templateId: string | null }[],
  templates: Record<Pipeline, TemplateStep[]>,
): boolean {
  const own = pipeline === "fractional" ? "fractional" : "job";
  const other = own === "job" ? "fractional" : "job";
  const stages = new Set(templates[own].map((step) => step.stage));
  const otherIds = new Set(templates[other].map((step) => step.id).filter((id): id is string => Boolean(id)));
  return rows.some((row) => !row.custom && (!stages.has(row.stage) || (row.templateId != null && otherIds.has(row.templateId))));
}

export function staleOpenCopies(
  template: TemplateStep[],
  stored: { name: string; status: string; templateId: string | null; custom: boolean }[],
): string[] {
  const ids = new Set(template.map((step) => step.id));
  const names = new Set(template.map((step) => step.name.trim().toLowerCase()));
  const found: string[] = [];
  const seen = new Set<string>();
  for (const step of stored) {
    const key = step.name.trim().toLowerCase();
    if (step.custom || step.status !== "done" || !step.templateId || ids.has(step.templateId) || !names.has(key) || seen.has(key)) continue;
    seen.add(key);
    found.push(step.name);
  }
  return found;
}

export function repeatedOpenNames(steps: { name: string; status: string }[]): string[] {
  const done = new Set(steps.filter((step) => step.status === "done").map((step) => stepKey(step.name)));
  const names: string[] = [];
  const seen = new Set<string>();
  for (const step of steps) {
    const key = stepKey(step.name);
    if (step.status !== "open" || !done.has(key) || seen.has(key)) continue;
    seen.add(key);
    names.push(step.name);
  }
  return names;
}

function stepKey(name: string): string {
  return name.trim().toLowerCase();
}

function preferStep(current: JourneyStepState | undefined, next: JourneyStepState | undefined): JourneyStepState | undefined {
  if (!next) return current;
  if (!current) return next;
  return statusRank(next.status) > statusRank(current.status) ? next : current;
}

function statusRank(status: string): number {
  if (status === "done") return 2;
  if (status === "skipped") return 1;
  return 0;
}

export function closeEntry(steps: JourneyStepState[], card: CardJourney): { outcome: string; stepName: string } | null {
  if (card.stage === "Offer" && card.step === "Declined") return { outcome: "Declined offer", stepName: "Decide" };
  if (!card.closedReason) return null;
  if (card.stage !== "Discarded" && card.stage !== "Lost" && card.stage !== "Closed") return null;
  const done = steps.filter((step) => step.status === "done");
  return { outcome: card.closedReason, stepName: done.at(-1)?.name ?? "Start" };
}

export function nextOpenStep(steps: JourneyStepState[], after = -1): JourneyStepState | null {
  return steps.find((step) => step.status === "open" && step.position > after) ?? steps.find((step) => step.status === "open") ?? null;
}

export function recordsStepTouch(stepName: string): boolean {
  return stepName.trim().toLowerCase() !== "follow up";
}

export type FocusChange = { position: number; status: "open" | "skipped"; clearDone: boolean; clearPlan: boolean };

export function focusJourneyChanges(steps: { position: number; status: string }[], target: number): FocusChange[] {
  const changes: FocusChange[] = [];
  for (const step of steps) {
    if (step.position < target && step.status === "open") {
      changes.push({ position: step.position, status: "skipped", clearDone: false, clearPlan: false });
    } else if (step.position === target) {
      changes.push({ position: step.position, status: "open", clearDone: true, clearPlan: false });
    } else if (step.position > target && step.status !== "open") {
      changes.push({ position: step.position, status: "open", clearDone: true, clearPlan: true });
    }
  }
  return changes;
}

export function boardLines(
  card: CardJourney & {
    nextStepDate: Date | null;
    lastTouchDate: Date | null;
    lastTouch: JourneyTouch | null;
    followUpDue: Date | null;
    followUpOverdue: boolean;
  },
  template: TemplateStep[],
  stored: JourneyStepState[] = [],
): { last: TileLine | null; next: TileLine | null; ageFrom: Date | null } {
  const steps = presentSteps(template, stored, card);
  const lastDone = [...steps].reverse().find((step) => step.status === "done") ?? null;
  const stepLine = lastDone
    ? line("step", "✓", lastDone.name, lastDone.doneAt ?? (card.lastTouch && !card.lastTouchDate ? card.lastTouch.date : card.lastTouchDate), "muted")
    : null;
  const touchLine = card.lastTouch ? line("touch", touchIcon(card.lastTouch.channel), card.lastTouch.summary, card.lastTouch.date, "muted") : null;
  const last = laterLine(stepLine, touchLine);
  const current = steps.find((step) => step.current) ?? null;
  const stale = (card.nextStep ?? "").trim() === STALE_LEAD_NEXT;
  let next: TileLine | null = null;
  if (current?.plannedAt) next = line("plan", "→", current.name, current.plannedAt, "plan");
  else if (card.nextStep && card.nextStepDate && !stale && !isInactiveRecord(card.stage, card.step)) {
    next = line("plan", "→", card.nextStep, card.nextStepDate, "plan");
  } else if (card.followUpDue && !isInactiveRecord(card.stage, card.step)) {
    next = line("follow", "⚠", "Follow up", card.followUpDue, card.followUpOverdue ? "overdue" : "due");
  }
  return { last, next, ageFrom: last?.at ?? card.lastTouchDate };
}

function laterLine(stepLine: TileLine | null, touchLine: TileLine | null): TileLine | null {
  if (!stepLine) return touchLine;
  if (!touchLine) return stepLine;
  if (!stepLine.at) return touchLine;
  if (!touchLine.at) return stepLine;
  return touchLine.at.getTime() > stepLine.at.getTime() ? touchLine : stepLine;
}

function line(kind: TileLine["kind"], icon: string, text: string, at: Date | null, tone: TileLine["tone"]): TileLine {
  return { kind, icon, text, at, tone };
}

export function touchIcon(channel: string): string {
  if (channel === "email") return "✉";
  if (channel === "linkedin") return "in";
  if (channel === "call") return "☎";
  return "•";
}

export function upcomingItems(steps: JourneyStepState[], followUp: { why: string; due: Date } | null): { text: string; at: Date }[] {
  const items: { text: string; at: Date }[] = [];
  if (followUp) items.push({ text: followUp.why, at: followUp.due });
  for (const step of steps) {
    if (step.status !== "open" || !step.plannedAt) continue;
    if (followUp && step.name.trim().toLowerCase() === followUp.why.trim().toLowerCase()) continue;
    items.push({ text: step.name, at: step.plannedAt });
  }
  return items.sort((a, b) => a.at.getTime() - b.at.getTime());
}

function doneThroughIndex(template: TemplateStep[], card: CardJourney): number {
  if (card.stage === "Lead") return -1;
  if (card.stage === "Closed") return template.length - 1;
  if (card.stage === "Offer" && card.step === "Declined") {
    const references = template.findIndex((step) => step.name === "References");
    if (references > 0) return references - 1;
    const negotiate = template.findIndex((step) => step.name === "Negotiate offer");
    return negotiate > 0 ? negotiate - 1 : -1;
  }
  if (card.stage === "Offer" && card.step === "Accepted") {
    const offer = template.findIndex((step) => step.stage === "Offer");
    return offer >= 0 ? offer : template.length - 1;
  }
  const index = matchIndex(template, card);
  if (index < 0) return -1;
  if (card.stage === "Discarded" || card.stage === "Lost") return index;
  if (!card.step && template[index]?.stage === card.stage) return entryStepDone(card.pipeline, card.stage) ? index : index - 1;
  return index - 1;
}

function matchIndex(template: TemplateStep[], card: CardJourney): number {
  if (card.step) {
    const byLabel = lastIndex(template, (step) => step.label === card.step || step.name === card.step);
    if (byLabel >= 0) return byLabel;
    const byStep = lastIndex(template, (step) => step.furthest === card.step);
    if (byStep >= 0) return byStep;
  }
  if (card.furthestStep) {
    const byFurthest = lastIndex(template, (step) => step.furthest === card.furthestStep);
    if (byFurthest >= 0) return byFurthest;
  }
  return template.findIndex((step) => step.stage === card.stage);
}

function lastIndex(template: TemplateStep[], match: (step: TemplateStep) => boolean): number {
  for (let index = template.length - 1; index >= 0; index -= 1) {
    const step = template[index];
    if (step && match(step)) return index;
  }
  return -1;
}

function blankStep(step: TemplateStep, status: StepStatus): JourneyStepState {
  return {
    id: "",
    templateId: step.id,
    position: step.position,
    name: step.name,
    stage: step.stage,
    label: step.label,
    furthest: step.furthest,
    interview: step.interview,
    custom: false,
    status,
    doneAt: null,
    plannedAt: null,
    note: null,
    interviewer: null,
    questions: null,
    prep: null,
    roundId: null,
    current: false,
  };
}

function markCurrent(steps: JourneyStepState[], active: boolean): JourneyStepState[] {
  const current = active ? steps.findIndex((step) => step.status === "open") : -1;
  return steps.map((step, index) => ({ ...step, current: index === current }));
}

export function pipelineOf(value: string): Pipeline {
  return value === "fractional" ? "fractional" : "job";
}
