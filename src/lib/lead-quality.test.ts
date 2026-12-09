import assert from "node:assert/strict";
import test from "node:test";
import { cleanReasons, countsInFunnel, disqualifyReasons, leadExampleSets, type ExampleCard } from "./lead-quality";

function example(patch: Partial<ExampleCard> & Pick<ExampleCard, "id" | "stage">): ExampleCard {
  return {
    pipeline: "job",
    step: null,
    furthestStep: null,
    closedReason: null,
    roundCount: 0,
    ...patch,
  };
}

test("job and fractional disqualify lists stay separate", () => {
  assert.equal(disqualifyReasons("job").includes("Not a PM role"), true);
  assert.equal(disqualifyReasons("fractional").includes("Not a PM role"), false);
  assert.equal(disqualifyReasons("fractional").includes("Wants full-time hire"), true);
});

test("a disqualified lead stays out of the funnel", () => {
  assert.equal(countsInFunnel({ disqualifiedAt: null }), true);
  assert.equal(countsInFunnel({ disqualifiedAt: "2026-12-03T00:00:00.000Z" }), false);
});

test("not eligible discards are bad examples and real conversations are good", () => {
  const sets = leadExampleSets([
    example({ id: "bad", stage: "Discarded", closedReason: "Not eligible", furthestStep: "Screening" }),
    example({ id: "offer", stage: "Offer", step: "Declined", furthestStep: "Offer received" }),
    example({ id: "progress", stage: "In progress", furthestStep: "Hiring manager" }),
    example({ id: "applied", stage: "Discarded", closedReason: "Rejected", furthestStep: "Applied" }),
    example({ id: "talked", stage: "Discarded", closedReason: "Rejected", furthestStep: "Screening" }),
    example({ id: "lead", stage: "Lead" }),
    example({ id: "fractional", pipeline: "fractional", stage: "Closed" }),
    example({ id: "contacted", pipeline: "fractional", stage: "Contacted" }),
  ]);
  assert.deepEqual(sets.bad.map((card) => card.id), ["bad"]);
  assert.deepEqual(
    sets.good.map((card) => card.id),
    ["offer", "progress", "talked", "fractional"],
  );
});

test("a bad verdict needs a known reason and drops duplicates", () => {
  assert.deepEqual(cleanReasons("job", "bad", ["Too junior", "Too junior", "Invented"]), ["Too junior"]);
  assert.throws(() => cleanReasons("job", "bad", []), /Choose at least one reason/);
  assert.deepEqual(cleanReasons("job", "good", []), []);
});

test("other stores the typed reason", () => {
  assert.deepEqual(cleanReasons("job", "bad", ["Other: Visa timing", "Too junior"]), ["Visa timing", "Too junior"]);
  assert.deepEqual(cleanReasons("fractional", "good", ["Other: Founder I know"]), ["Founder I know"]);
  assert.throws(() => cleanReasons("job", "bad", ["Other"]), /Add the other reason/);
  assert.throws(() => cleanReasons("job", "good", ["Other: "]), /Add the other reason/);
});
