import assert from "node:assert/strict";
import test from "node:test";
import { defaultTemplate, deriveSteps, isForeignJourney, remapSteps, stepsToTick, type StepRow } from "./card-journey";

function rows(pipeline: string, done: string[], custom: string[] = []): StepRow[] {
  const base: StepRow[] = defaultTemplate(pipeline).map((step) => ({
    templateId: step.id as string | null,
    name: step.name,
    stage: step.stage,
    label: step.label,
    furthest: step.furthest,
    interview: step.interview,
    custom: false,
    status: done.includes(step.name) ? "done" : "open",
    doneAt: done.includes(step.name) ? new Date("2026-12-01T17:00:00Z") : null,
    plannedAt: null,
    note: done.includes(step.name) ? `note ${step.name}` : null,
    interviewer: null,
    questions: null,
    prep: null,
    roundId: null,
    position: step.position,
  }));
  for (const name of custom) base.splice(2, 0, { ...base[0], templateId: null, name, stage: "", custom: true, status: "open", doneAt: null, note: null, position: 2 });
  return base.map((row, position) => ({ ...row, position }));
}

test("moving to Applied ticks the earlier steps and Send application", () => {
  const ticked = stepsToTick(defaultTemplate("job"), "job", "Applied", rows("job", ["Research company"])).map((row) => row.name);
  assert.deepEqual(ticked, ["Networking", "Send application"]);
});

test("moving a job card to In progress ticks the earlier stages only, never custom steps", () => {
  const ticked = stepsToTick(defaultTemplate("job"), "job", "In progress", rows("job", [], ["Coffee chat"])).map((row) => row.name);
  assert.deepEqual(ticked, ["Research company", "Networking", "Send application", "Follow up"]);
});

test("Lead, Discarded and Lost tick nothing", () => {
  for (const stage of ["Lead", "Discarded", "Lost"]) assert.deepEqual(stepsToTick(defaultTemplate("job"), "job", stage, rows("job", [])), []);
});

test("a pipeline move keeps done steps by name and does not reset progress", () => {
  const job = rows("job", ["Research company", "Networking", "Send application", "Follow up"], ["Coffee chat"]);
  const next = remapSteps(job, defaultTemplate("fractional"));
  const byName = new Map(next.map((row) => [row.name, row]));
  assert.equal(byName.get("Research company")?.status, "done");
  assert.equal(byName.get("Networking")?.status, "done");
  assert.equal(byName.get("Follow up")?.status, "done");
  assert.equal(byName.get("Follow up")?.note, "note Follow up");
  assert.equal(byName.get("Send intro email")?.status, "open");
  assert.equal(byName.has("Send application"), false);
  assert.equal(byName.get("Coffee chat")?.custom, true);
  assert.deepEqual(next.map((row) => row.position), next.map((_, index) => index));
  assert.equal(next.filter((row) => !row.custom).length, defaultTemplate("fractional").length);
  // Then the stage sync ticks the rest up to the new stage.
  const ticked = stepsToTick(defaultTemplate("fractional"), "fractional", "Contacted", next).map((row) => row.name);
  assert.deepEqual(ticked, []);
});

test("Offer never ticks Negotiate offer, a move or a new card", () => {
  const ticked = stepsToTick(defaultTemplate("job"), "job", "Offer", rows("job", [])).map((row) => row.name);
  assert.equal(ticked.includes("Negotiate offer"), false);
  assert.equal(ticked.at(-1), "References");
  const card = { pipeline: "job", stage: "Offer", step: null, furthestStep: null, closedReason: null, nextStep: null };
  const derived = deriveSteps(defaultTemplate("job"), card);
  assert.equal(derived.find((step) => step.name === "Negotiate offer")?.status, "open");
  assert.equal(derived.find((step) => step.name === "References")?.status, "done");
});

test("a fractional card entering In progress ticks Intro call, Contacted does not tick Send intro email", () => {
  assert.deepEqual(stepsToTick(defaultTemplate("fractional"), "fractional", "In progress", rows("fractional", [])).map((row) => row.name), [
    "Research company",
    "Networking",
    "Send intro email",
    "Follow up",
    "Intro call",
  ]);
  assert.deepEqual(stepsToTick(defaultTemplate("fractional"), "fractional", "Contacted", rows("fractional", [])).map((row) => row.name), ["Research company", "Networking"]);
});

test("steps left from a move out of Fractional PM are rebuilt for the job card, then Send application is ticked", () => {
  // Like Brightloop: a job card in Applied that still has its fractional steps.
  const templates = { job: defaultTemplate("job"), fractional: defaultTemplate("fractional") };
  const left = rows("fractional", ["Research company", "Networking", "Send intro email"]);
  assert.equal(isForeignJourney("job", left, templates), true);
  assert.equal(isForeignJourney("fractional", left, templates), false);
  assert.equal(isForeignJourney("job", rows("job", []), templates), false);
  const rebuilt = remapSteps(left, templates.job);
  assert.equal(isForeignJourney("job", rebuilt, templates), false);
  assert.equal(rebuilt.find((row) => row.name === "Send application")?.stage, "Applied");
  const ticked = stepsToTick(templates.job, "job", "Applied", rebuilt).map((row) => row.name);
  assert.deepEqual(ticked, ["Send application"]);
});
