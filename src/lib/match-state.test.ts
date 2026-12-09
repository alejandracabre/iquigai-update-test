import assert from "node:assert/strict";
import test from "node:test";
import { matchHandoff, matchIsStale, matchState } from "./match";

test("the Match section has one state per step", () => {
  assert.equal(matchState({ hasCv: false, hasJd: true, score: null }), "no_cv");
  assert.equal(matchState({ hasCv: true, hasJd: false, score: null }), "no_jd");
  assert.equal(matchState({ hasCv: true, hasJd: true, score: null }), "ready");
  assert.equal(matchState({ hasCv: true, hasJd: true, score: 72 }), "scored");
  // A saved result still shows when the description is gone.
  assert.equal(matchState({ hasCv: true, hasJd: false, score: 40 }), "scored");
});

test("a match is out of date when the CV or the description changed", () => {
  const cv = "2026-12-01T00:00:00.000Z";
  const base = { scored: true, matchCvAt: cv, cvUpdatedAt: cv };
  // Card keys were saved without the kind: same text is not out of date.
  assert.equal(matchIsStale({ ...base, matchJdKey: "abc", jdKey: "role:abc" }), false);
  assert.equal(matchIsStale({ ...base, matchJdKey: "role:abc", jdKey: "role:abc" }), false);
  assert.equal(matchIsStale({ ...base, matchJdKey: "abc", jdKey: "role:def" }), true);
  assert.equal(matchIsStale({ ...base, cvUpdatedAt: "2026-12-05T00:00:00.000Z", matchJdKey: "abc", jdKey: "role:abc" }), true);
  assert.equal(matchIsStale({ ...base, scored: false, matchJdKey: null, jdKey: "role:abc" }), false);
});

test("the no-key prompt names the card and never carries the Master CV", () => {
  const prompt = matchHandoff({ id: "rec1", name: "Acme" });
  assert.match(prompt, /^Match card Acme \(record_id rec1\) against my Master CV and save it with set_match_score\./);
  assert.match(prompt, /Do not paste the Master CV/);
  assert.doesNotMatch(prompt, /\u2014/);
});
