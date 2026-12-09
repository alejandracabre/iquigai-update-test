import assert from "node:assert/strict";
import test from "node:test";
import { tileMatchScore } from "./tile-score";

test("a card score shows when the posting has none", () => {
  const score = tileMatchScore({
    jobPostUrl: "https://app.careerpuck.com/examplecorp/product-manager",
    matchRate: 12,
    matchReasons: ["Scope matches"],
    postings: [],
  });
  assert.deepEqual(score, { score: 12, reasons: ["Scope matches"], missing: [], cost: null });
});

test("a posting score wins over the card score", () => {
  const score = tileMatchScore({
    jobPostUrl: "https://acme.com/jobs/pm/",
    matchRate: 12,
    matchReasons: ["Card"],
    postings: [{ url: "https://acme.com/jobs/pm", score: 80, reasons: ["Posting"], missing: ["Comp"], cost: 0.02 }],
  });
  assert.equal(score?.score, 80);
  assert.deepEqual(score?.reasons, ["Posting"]);
});

test("a different posting does not hide the card score", () => {
  const score = tileMatchScore({
    jobPostUrl: "https://acme.com/jobs/pm",
    matchRate: 12,
    matchReasons: ["Card"],
    postings: [{ url: "https://acme.com/jobs/other", score: 80, reasons: ["Other"], missing: [], cost: null }],
  });
  assert.equal(score?.score, 12);
});
