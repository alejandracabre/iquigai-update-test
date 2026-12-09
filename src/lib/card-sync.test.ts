import assert from "node:assert/strict";
import test from "node:test";
import { mergeIncoming } from "./card-sync";

// Values: [pipeline label, stage, step, notes]
test("a move elsewhere shows in the header right away when nothing was edited", () => {
  const baseline = ["Job search", "Applied", "", "Met at a meetup"];
  const sync = mergeIncoming(baseline, baseline, ["Job search", "In progress", "Screening", "Met at a meetup"]);
  assert.deepEqual(sync.values, ["Job search", "In progress", "Screening", "Met at a meetup"]);
  assert.equal(sync.changed, true);
  assert.equal(sync.askReload, false);
});

test("unsaved edits are kept and the window asks to reload", () => {
  const baseline = ["Job search", "Applied", "", "Met at a meetup"];
  const local = ["Job search", "Applied", "", "Met at a meetup. Follow up Friday."];
  const sync = mergeIncoming(baseline, local, ["Fractional PM", "Contacted", "", "Changed by Claude"]);
  // Untouched header fields still update; the edited note is kept.
  assert.deepEqual(sync.values, ["Fractional PM", "Contacted", "", "Met at a meetup. Follow up Friday."]);
  assert.equal(sync.askReload, true);
  // The new baseline is the server copy, so the edit still counts as unsaved.
  assert.notEqual(sync.values[3], sync.baseline[3]);
});

test("nothing new means no change and no question", () => {
  const baseline = ["Job search", "Applied", "", ""];
  const sync = mergeIncoming(baseline, ["Job search", "Offer", "", ""], baseline);
  assert.equal(sync.changed, false);
  assert.equal(sync.askReload, false);
  assert.deepEqual(sync.values, ["Job search", "Offer", "", ""]);
});
