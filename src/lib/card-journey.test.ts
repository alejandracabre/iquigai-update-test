import assert from "node:assert/strict";
import test from "node:test";
import {
  boardLines,
  closeDestination,
  closeEntry,
  defaultTemplate,
  forwardStage,
  mergeStored,
  presentSteps,
  repeatedOpenNames,
  staleOpenCopies,
  tickThroughIndex,
  shouldClearLeadNext,
  type JourneyStepState,
} from "./card-journey";

const job = defaultTemplate("job");

test("Roadmap is through the first call, with the hiring manager interview current", () => {
  const steps = presentSteps(job, [], {
    pipeline: "job",
    stage: "In progress",
    step: "Hiring manager",
    furthestStep: "Hiring manager",
    closedReason: null,
    nextStep: null,
  });
  assert.equal(steps.find((step) => step.name === "Recruiter screen")?.status, "done");
  assert.equal(steps.find((step) => step.name === "Prepare hiring manager interview")?.status, "done");
  assert.equal(steps.find((step) => step.name === "Hiring manager interview")?.current, true);
  assert.equal(steps.find((step) => step.name === "Hiring manager interview")?.status, "open");
  assert.equal(steps.find((step) => step.name === "Prepare take home")?.status, "open");
  assert.equal(steps.find((step) => step.name === "Prepare take home")?.current, false);
});

test("an applied card has sent the application and is booking the first call", () => {
  const steps = presentSteps(job, [], {
    pipeline: "job",
    stage: "Applied",
    step: null,
    furthestStep: "Applied",
    closedReason: null,
    nextStep: null,
  });
  assert.equal(steps.find((step) => step.name === "Send application")?.status, "done");
  assert.equal(steps.find((step) => step.name === "Follow up")?.current, true);
});

test("a lead has no completed steps and drops the stale next step", () => {
  assert.equal(shouldClearLeadNext({ stage: "Lead", nextStep: "Find the PM lead or an open role" }), true);
  assert.equal(shouldClearLeadNext({ stage: "Applied", nextStep: "Find the PM lead or an open role" }), false);
  const steps = presentSteps(job, [], {
    pipeline: "job",
    stage: "Lead",
    step: null,
    furthestStep: null,
    closedReason: null,
    nextStep: "Find the PM lead or an open role",
  });
  assert.equal(steps.every((step) => step.status === "open"), true);
  assert.equal(steps.find((step) => step.name === "Research company")?.current, true);
});

test("a declined offer closes at Decide and leaves references and negotiation open", () => {
  const card = {
    pipeline: "job",
    stage: "Offer",
    step: "Declined",
    furthestStep: "Offer received",
    closedReason: null,
    nextStep: null,
  };
  const steps = presentSteps(job, [], card);
  assert.equal(steps.find((step) => step.name === "Thank-you note")?.status, "done");
  assert.equal(steps.find((step) => step.name === "References")?.status, "open");
  assert.equal(steps.find((step) => step.name === "Negotiate offer")?.status, "open");
  assert.equal(steps.find((step) => step.name === "Decide")?.status, "open");
  assert.equal(steps.find((step) => step.current), undefined);
  assert.deepEqual(closeEntry(steps, card), { outcome: "Declined offer", stepName: "Decide" });
});

test("a discarded card closes at its furthest step", () => {
  const card = {
    pipeline: "job",
    stage: "Discarded",
    step: null,
    furthestStep: "Hiring manager",
    closedReason: "Rejected",
    nextStep: null,
  };
  const steps = presentSteps(job, [], card);
  assert.equal(steps.find((step) => step.name === "Hiring manager interview")?.status, "done");
  assert.equal(steps.find((step) => step.name === "Hiring manager interview")?.current, false);
  assert.equal(steps.find((step) => step.name === "Prepare take home")?.status, "open");
  assert.deepEqual(closeEntry(steps, card), { outcome: "Rejected", stepName: "Hiring manager interview" });
  assert.deepEqual(closeDestination("job", "Rejected"), { stage: "Discarded", step: null, closedReason: "Rejected" });
  assert.deepEqual(closeDestination("job", "Accepted"), { stage: "Offer", step: "Accepted", closedReason: null });
  assert.deepEqual(closeDestination("fractional", "Accepted"), { stage: "Closed", step: null, closedReason: null });
});

test("a completed step keeps its name when the template is renamed", () => {
  const stored: JourneyStepState = {
    id: "row",
    templateId: job[0]?.id ?? "",
    position: 0,
    name: "Research company",
    stage: "Applied",
    label: "",
    furthest: "Applied",
    interview: false,
    custom: false,
    status: "done",
    doneAt: new Date("2026-12-01T17:00:00Z"),
    plannedAt: null,
    note: null,
    interviewer: null,
    questions: null,
    prep: null,
    roundId: null,
    current: false,
  };
  const renamed = job.map((step, index) => (index === 0 ? { ...step, name: "Applied online" } : step));
  const merged = mergeStored(renamed, [stored]);
  assert.equal(merged[0]?.name, "Research company");
  assert.equal(merged[0]?.status, "done");
  assert.equal(merged[1]?.name, "Networking");
});

test("a done step with an old template id is not drawn again as open", () => {
  const fractional = defaultTemplate("fractional");
  const stored = fractional.slice(0, 3).map((step, index) => ({
    ...blank(step),
    id: `old-${index}`,
    templateId: `default:fractional:${index}`,
    status: "done" as const,
    doneAt: new Date("2026-12-01T17:00:00Z"),
  }));
  const live = fractional.map((step, index) => ({ ...step, id: `db-${index}` }));
  const merged = presentSteps(live, stored, {
    pipeline: "fractional",
    stage: "Contacted",
    step: null,
    furthestStep: null,
    closedReason: null,
    nextStep: null,
  });
  const names = merged.map((step) => step.name);
  assert.equal(names.filter((name) => name === "Research company").length, 1);
  assert.equal(merged.find((step) => step.name === "Research company")?.status, "done");
  assert.equal(merged.find((step) => step.current)?.name, "Follow up");
  assert.deepEqual(
    merged.slice(0, 4).map((step) => step.name),
    ["Research company", "Networking", "Send intro email", "Follow up"],
  );
  assert.deepEqual(repeatedOpenNames(merged), []);
  assert.deepEqual(staleOpenCopies(live, stored), ["Research company", "Networking", "Send intro email"]);
});

test("a done step matched by name stays in template order when its stored position is reversed", () => {
  const fractional = defaultTemplate("fractional");
  const live = fractional.map((step, index) => ({ ...step, id: `db-${index}` }));
  const stored = [0, 1, 2].flatMap((index) => {
    const step = fractional[index];
    if (!step) return [];
    return [{
      ...blank(step),
      id: `old-${index}`,
      templateId: `default:fractional:${index}`,
      position: 2 - index,
      status: "done" as const,
      doneAt: new Date(`2026-12-0${index + 1}T17:00:00Z`),
    }];
  });
  const merged = presentSteps(live, [...stored].reverse(), {
    pipeline: "fractional",
    stage: "Contacted",
    step: null,
    furthestStep: null,
    closedReason: null,
    nextStep: null,
  });
  assert.deepEqual(
    merged.filter((step) => step.status === "done").map((step) => step.name),
    ["Research company", "Networking", "Send intro email"],
  );
  assert.deepEqual(
    merged.slice(0, 3).map((step) => step.position),
    [0, 1, 2],
  );
});

test("a step moves the card forward and a closed stage stays put", () => {
  assert.equal(forwardStage("job", "Lead", "Applied"), "Applied");
  assert.equal(forwardStage("job", "In progress", "Applied"), "In progress");
  assert.equal(forwardStage("job", "Offer", "Applied"), "Offer");
  assert.equal(forwardStage("job", "Discarded", "In progress"), "Discarded");
  assert.equal(forwardStage("fractional", "Contacted", "In progress"), "In progress");
  assert.equal(forwardStage("fractional", "Closed", "Contacted"), "Closed");
  assert.equal(forwardStage("fractional", "Lost", "Closed"), "Lost");
  const job = defaultTemplate("job");
  assert.equal(job[tickThroughIndex(job, "job", "Applied")]?.name, "Send application");
  assert.equal(job[tickThroughIndex(job, "job", "In progress")]?.name, "Follow up");
  assert.equal(job[tickThroughIndex(job, "job", "Offer")]?.name, "References");
  assert.equal(tickThroughIndex(job, "job", "Lead"), -1);
  assert.equal(tickThroughIndex(job, "job", "Discarded"), -1);
  const fractional = defaultTemplate("fractional");
  assert.equal(fractional[tickThroughIndex(fractional, "fractional", "Contacted")]?.name, "Networking");
  assert.equal(fractional[tickThroughIndex(fractional, "fractional", "In progress")]?.name, "Intro call");
  assert.equal(fractional[tickThroughIndex(fractional, "fractional", "Closed")]?.name, "Fee negotiation");
});

test("the tile shows the last event and only a real next line", () => {
  const lines = boardLines(
    {
      pipeline: "job",
      stage: "In progress",
      step: "Hiring manager",
      furthestStep: "Hiring manager",
      closedReason: null,
      nextStep: "Hiring manager interview",
      nextStepDate: new Date("2026-12-05T17:00:00Z"),
      lastTouchDate: new Date("2026-12-01T17:00:00Z"),
      lastTouch: { date: new Date("2026-11-28T17:00:00Z"), channel: "email", summary: "Recruiter replied" },
      followUpDue: new Date("2026-12-11T17:00:00Z"),
      followUpOverdue: false,
    },
    job,
  );
  assert.equal(lines.last?.icon, "✓");
  assert.equal(lines.last?.text, "Prepare hiring manager interview");
  assert.equal(lines.next?.icon, "→");
  assert.equal(lines.next?.text, "Hiring manager interview");
  assert.equal(lines.next?.tone, "plan");

  const lead = boardLines(
    {
      pipeline: "job",
      stage: "Lead",
      step: null,
      furthestStep: null,
      closedReason: null,
      nextStep: "Find the PM lead or an open role",
      nextStepDate: new Date("2026-11-30T17:00:00Z"),
      lastTouchDate: null,
      lastTouch: null,
      followUpDue: new Date("2026-11-30T17:00:00Z"),
      followUpOverdue: true,
    },
    job,
  );
  assert.equal(lead.last, null);
  assert.equal(lead.next?.text, "Follow up");
  assert.equal(lead.next?.tone, "overdue");
});

function blank(step: { id: string; position: number; name: string; stage: string; label: string; furthest: string; interview: boolean }): JourneyStepState {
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
    status: "open",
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
