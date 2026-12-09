import assert from "node:assert/strict";
import test from "node:test";
import { DEMO_CARDS, demoKey } from "./demo-cards";

test("demo cards are five fictional companies on each pipeline", () => {
  assert.equal(DEMO_CARDS.length, 10);
  assert.equal(DEMO_CARDS.filter((card) => card.pipeline === "job").length, 5);
  assert.equal(DEMO_CARDS.filter((card) => card.pipeline === "fractional").length, 5);
  assert.equal(new Set(DEMO_CARDS.map(demoKey)).size, 10);
  for (const card of DEMO_CARDS) {
    assert.equal(card.notes.includes("Fictional"), true);
  }
});
