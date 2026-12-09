import assert from "node:assert/strict";
import test from "node:test";
import { defaultTemplate, presentSteps } from "./card-journey";
import { chipAction, chipState, journeyHeadline, journeyPhases } from "./journey-phases";

function steps(pipeline: string, stage: string) {
  return presentSteps(defaultTemplate(pipeline), [], { pipeline, stage, step: null, furthestStep: null, closedReason: null, nextStep: null });
}

test("job steps fall into Apply, Interview and Close", () => {
  const phases = journeyPhases("job", steps("job", "Applied"));
  assert.deepEqual(phases.map((phase) => phase.name), ["Apply", "Interview", "Close"]);
  assert.equal(phases[0].steps[0].name, "Research company");
  assert.equal(phases[0].steps.at(-1)?.name, "Follow up");
  assert.equal(phases[1].steps[0].name, "Recruiter screen");
  assert.equal(phases[1].steps.at(-1)?.name, "Culture fit");
  assert.equal(phases[2].steps[0].name, "Thank-you note");
  assert.equal(phases[2].steps.at(-1)?.name, "Decide");
});

test("fractional steps fall into Reach out, Pitch and Close", () => {
  const phases = journeyPhases("fractional", steps("fractional", "Lead"));
  assert.deepEqual(phases.map((phase) => [phase.name, phase.steps.length]), [["Reach out", 4], ["Pitch", 4], ["Close", 1]]);
});

test("a custom step joins the phase before it, and a renamed start step uses its stage", () => {
  const base = steps("job", "Lead").map((step) => ({ ...step }));
  base.splice(4, 0, { ...base[3], name: "Coffee chat", stage: "", custom: true, position: 99 });
  const renamed = base.map((step) => (step.name === "Recruiter screen" ? { ...step, name: "Phone screen" } : step));
  const phases = journeyPhases("job", renamed);
  assert.equal(phases[0].steps.at(-1)?.name, "Coffee chat");
  assert.equal(phases[1].steps[0].name, "Phone screen");
});

test("the headline names the current step, the count and the next step", () => {
  const list = steps("job", "Applied");
  assert.equal(journeyHeadline(list), "Follow up · step 4 of 16 · next: Recruiter screen");
  assert.equal(journeyHeadline([]), "No steps yet");
  const phases = journeyPhases("job", list);
  assert.equal(phases.find((phase) => phase.current)?.name, "Apply");
});

test("chips show done, current and upcoming, and a click ticks or unticks", () => {
  const list = steps("job", "Applied");
  assert.equal(chipState(list[0]), "done");
  assert.equal(chipState(list[3]), "current");
  assert.equal(chipState(list[5]), "upcoming");
  assert.equal(chipAction(list[0]), "reopen");
  assert.equal(chipAction(list[3]), "done");
  assert.equal(chipAction({ ...list[3], status: "skipped" }), "reopen");
});
