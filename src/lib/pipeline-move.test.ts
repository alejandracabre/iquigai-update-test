import assert from "node:assert/strict";
import test from "node:test";
import { moveStep, moveTouchSummary, suggestPipelineMove } from "./pipeline-move";

test("job cards land on the matching fractional column", () => {
  assert.deepEqual(suggestPipelineMove("job", "Lead"), { pipeline: "fractional", stage: "Lead", step: null });
  assert.deepEqual(suggestPipelineMove("job", "Applied"), { pipeline: "fractional", stage: "Contacted", step: null });
  assert.deepEqual(suggestPipelineMove("job", "In progress"), { pipeline: "fractional", stage: "In progress", step: "Intro call" });
  assert.deepEqual(suggestPipelineMove("job", "Offer"), { pipeline: "fractional", stage: "In progress", step: "Fee negotiation" });
  assert.deepEqual(suggestPipelineMove("job", "Discarded"), { pipeline: "fractional", stage: "Lost", step: null });
  assert.equal(moveTouchSummary("job"), "Moved from Job search to Freelance & consulting");
});

test("fractional cards land on the matching job column", () => {
  assert.deepEqual(suggestPipelineMove("fractional", "Lead"), { pipeline: "job", stage: "Lead", step: null });
  assert.deepEqual(suggestPipelineMove("fractional", "Contacted"), { pipeline: "job", stage: "Applied", step: null });
  assert.deepEqual(suggestPipelineMove("fractional", "In progress"), { pipeline: "job", stage: "In progress", step: "Screening" });
  assert.deepEqual(suggestPipelineMove("fractional", "Closed"), { pipeline: "job", stage: "Offer", step: null });
  assert.deepEqual(suggestPipelineMove("fractional", "Lost"), { pipeline: "job", stage: "Discarded", step: null });
  assert.equal(moveTouchSummary("fractional"), "Moved from Freelance & consulting to Job search");
});

test("a column with no label keeps the step empty", () => {
  assert.equal(moveStep("job", "Offer", null), null);
  assert.equal(moveStep("job", "Lead", "Screening"), null);
  assert.equal(moveStep("fractional", "In progress", "Intro call"), "Intro call");
  assert.throws(() => moveStep("job", "In progress", "Intro call"), /label/);
});
