// Journey steps grouped into phases, one chip row per phase. Pure, so it is
// tested without a browser.

export type PhaseStep = { position: number; name: string; stage: string; status: string; current: boolean; custom?: boolean };

type PhaseRule = { name: string; starts: string; stages: string[] };

// Each phase starts at a named step. A renamed start step falls back to the
// step's stage, and a custom step joins the phase of the step before it.
const PHASES: Record<string, PhaseRule[]> = {
  job: [
    { name: "Apply", starts: "research company", stages: ["Lead", "Applied"] },
    { name: "Interview", starts: "recruiter screen", stages: ["In progress"] },
    { name: "Close", starts: "thank-you note", stages: ["Offer"] },
  ],
  fractional: [
    { name: "Reach out", starts: "research company", stages: ["Lead", "Contacted"] },
    { name: "Pitch", starts: "intro call", stages: ["In progress"] },
    { name: "Close", starts: "contract signed", stages: ["Closed"] },
  ],
};

export type Phase<T extends PhaseStep> = { name: string; steps: T[]; current: boolean };

export function journeyPhases<T extends PhaseStep>(pipeline: string, steps: T[]): Phase<T>[] {
  const rules = PHASES[pipeline === "fractional" ? "fractional" : "job"];
  const phases: Phase<T>[] = rules.map((rule) => ({ name: rule.name, steps: [], current: false }));
  let index = 0;
  for (const step of steps) {
    const key = step.name.trim().toLowerCase();
    const byName = rules.findIndex((rule) => rule.starts === key);
    const byStage = step.custom ? -1 : rules.findIndex((rule) => rule.stages.includes(step.stage));
    // Never go back to an earlier phase.
    index = Math.max(index, byName, byStage);
    phases[index].steps.push(step);
    if (step.current) phases[index].current = true;
  }
  const visible = phases.filter((phase) => phase.steps.length);
  // A closed journey has no current step: the phase of the last done step is current.
  if (visible.length && !visible.some((phase) => phase.current)) {
    const last = [...visible].reverse().find((phase) => phase.steps.some((step) => step.status === "done")) ?? visible[0];
    last.current = true;
  }
  return visible;
}

// The line above the chips: "Send application · step 3 of 15 · next: Follow up".
export function journeyHeadline(steps: PhaseStep[]): string {
  if (!steps.length) return "No steps yet";
  const index = steps.findIndex((step) => step.current);
  if (index < 0) {
    const done = steps.filter((step) => step.status === "done");
    const last = done[done.length - 1];
    return `${last?.name ?? steps[0].name} · step ${done.length} of ${steps.length}`;
  }
  const next = steps.slice(index + 1).find((step) => step.status === "open");
  const head = `${steps[index].name} · step ${index + 1} of ${steps.length}`;
  return next ? `${head} · next: ${next.name}` : head;
}

export type ChipState = "done" | "current" | "skipped" | "upcoming";

export function chipState(step: PhaseStep): ChipState {
  if (step.status === "done") return "done";
  if (step.status === "skipped") return "skipped";
  return step.current ? "current" : "upcoming";
}

// Clicking a chip: an open step is ticked done; a done or skipped step is
// unticked by making it the current step again (later steps reopen).
export function chipAction(step: PhaseStep): "done" | "reopen" {
  return step.status === "open" ? "done" : "reopen";
}
