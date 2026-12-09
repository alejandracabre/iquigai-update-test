import assert from "node:assert/strict";
import test from "node:test";
import { journeyProgress } from "./journey-progress";

const step = (name: string, status: string, current = false) => ({ name, status, current });

test("the current step gives the position and name", () => {
  const result = journeyProgress([step("Lead", "done"), step("Applied", "done"), step("Screening", "open", true), step("Offer", "open")]);
  assert.deepEqual(result, { step: 3, total: 4, label: "Screening", ratio: 0.5 });
});

test("with no current step the last done step is shown", () => {
  const result = journeyProgress([step("Lead", "done"), step("Applied", "skipped"), step("Offer", "done")]);
  assert.equal(result.step, 3);
  assert.equal(result.label, "Offer");
  assert.equal(result.ratio, 1);
});

test("an empty journey is safe", () => {
  assert.deepEqual(journeyProgress([]), { step: 0, total: 0, label: "", ratio: 0 });
});
