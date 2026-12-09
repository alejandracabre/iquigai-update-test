import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY_TEXT, columnNotes, type ColumnInput } from "./drawer-empty";

const bare: ColumnInput = { pipeline: "job", loading: false, failed: false, pitch: "", jobPostUrl: "", website: "", description: "", rounds: 0, contacts: 0 };

test("a card with no data still shows something in every column", () => {
  for (const pipeline of ["job", "fractional"] as const) {
    const notes = columnNotes({ ...bare, pipeline });
    assert.ok(notes.opportunity.length > 0, `${pipeline} opportunity`);
    assert.ok(notes.company.length > 0, `${pipeline} company`);
    assert.ok(notes.contacts.length > 0, `${pipeline} contacts`);
  }
  assert.ok(columnNotes({ ...bare, pipeline: "fractional" }).opportunity.includes(EMPTY_TEXT.scope));
  assert.equal(EMPTY_TEXT.scope, "No scope yet. Paste it here.");
});

test("no company website, no contacts, loading, and a failed load each have their own text", () => {
  assert.ok(columnNotes({ ...bare, website: "" }).company.includes(EMPTY_TEXT.website));
  assert.deepEqual(columnNotes({ ...bare, contacts: 0 }).contacts, [EMPTY_TEXT.contacts]);
  assert.deepEqual(columnNotes({ ...bare, loading: true }).contacts, [EMPTY_TEXT.contactsLoading]);
  const failed = columnNotes({ ...bare, failed: true });
  assert.deepEqual(failed.contacts, [EMPTY_TEXT.loadFailed]);
  assert.ok(failed.opportunity.includes(EMPTY_TEXT.loadFailed));
  // Drafts say they are loading instead of "0" before the card has loaded.
  assert.equal(EMPTY_TEXT.draftsLoading, "Loading drafts...");
  // Rounds are not called empty while they are still loading.
  assert.ok(!columnNotes({ ...bare, loading: true }).opportunity.includes(EMPTY_TEXT.rounds));
});

test("a full card has no empty notes", () => {
  const notes = columnNotes({ ...bare, jobPostUrl: "https://x.example/job", website: "x.example", description: "Payments", rounds: 2, contacts: 1 });
  assert.deepEqual(notes, { opportunity: [], company: [], contacts: [] });
});
