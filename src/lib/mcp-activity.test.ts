import assert from "node:assert/strict";
import test from "node:test";
import { focusJourneyChanges, recordsStepTouch } from "./card-journey";
import { describeUndo, emptyMcpNotes, undoFor, withNotes, type CardSnap } from "./mcp-activity";

test("marking Follow up done does not need another Follow up touch", () => {
  assert.equal(recordsStepTouch("Follow up"), false);
  assert.equal(recordsStepTouch("Send application"), true);
});

test("making a done step current reopens it and clears the steps after it", () => {
  const changes = focusJourneyChanges(
    [
      { position: 0, status: "done" },
      { position: 1, status: "done" },
      { position: 2, status: "done" },
      { position: 3, status: "open" },
    ],
    1,
  );
  assert.deepEqual(changes, [
    { position: 1, status: "open", clearDone: true, clearPlan: false },
    { position: 2, status: "open", clearDone: true, clearPlan: true },
  ]);
});

test("an open earlier step is skipped when a later step becomes current", () => {
  const changes = focusJourneyChanges(
    [
      { position: 0, status: "open" },
      { position: 1, status: "open" },
    ],
    1,
  );
  assert.equal(changes.find((change) => change.position === 0)?.status, "skipped");
  assert.equal(changes.find((change) => change.position === 1)?.status, "open");
});

test("undo restores the journey and drops the touch the change added", () => {
  const before = snap({
    steps: [{ id: "step-1", status: "done", doneAt: "2026-12-01T17:00:00.000Z", plannedAt: null }],
    touchIds: ["touch-1"],
  });
  const after = snap({
    fields: { ...before.fields, nextStep: "Recruiter screen" },
    steps: [{ id: "step-1", status: "open", doneAt: null, plannedAt: null }],
    touchIds: ["touch-1", "touch-2"],
  });
  const undo = undoFor(before, after);
  assert.equal(undo?.type, "restore");
  if (undo?.type === "restore") {
    assert.equal(undo.fields.nextStep, "Research company");
    assert.equal(undo.steps[0]?.status, "done");
    assert.deepEqual(undo.removeTouchIds, ["touch-2"]);
    const restored = describeUndo("Reopened Research company on Acme Corp", undo);
    assert.equal(restored.summary, "Reopened Research company on Acme Corp");
    assert.equal(restored.restored?.nextStep, "Research company");
    assert.equal(restored.steps[0]?.status, "done");
    assert.deepEqual(restored.removedTouchIds, ["touch-2"]);
    assert.equal(restored.removedRecord, false);
  }
});

test("undo of a new card removes that card", () => {
  const undo = undoFor(null, snap());
  assert.deepEqual(undo, { type: "delete_record", recordId: "card-1" });
  if (undo) {
    const restored = describeUndo("Created a card on Acme Corp", undo);
    assert.equal(restored.removedRecord, true);
    assert.equal(restored.recordId, "card-1");
    assert.equal(restored.restored, null);
  }
});

test("undo drops journey steps the change created", () => {
  const before = snap();
  const after = snap({
    steps: [{ id: "step-new", status: "done", doneAt: "2026-12-04T17:00:00.000Z", plannedAt: null }],
    fields: { ...snap().fields, stage: "Applied" },
  });
  const undo = undoFor(before, after);
  assert.equal(undo?.type, "restore");
  if (undo?.type === "restore") {
    assert.equal(undo.fields.stage, "Lead");
    assert.deepEqual(undo.removeStepIds, ["step-new"]);
  }
});

test("undo drops an interview round the change added", () => {
  const before = snap();
  const after = snap({ roundIds: ["round-1"] });
  const undo = undoFor(before, after);
  assert.equal(undo?.type, "restore");
  if (undo?.type === "restore") assert.deepEqual(undo.removeRoundIds, ["round-1"]);
});

test("a draft, a suggestion, and a new contact stay in the undo", () => {
  const undo = withNotes(null, "card-1", {
    ...emptyMcpNotes(),
    draftIds: ["draft-1"],
    suggestions: [{ id: "sug-1", status: "pending" }],
    contacts: [
      {
        id: "contact-1",
        created: true,
        recordId: "card-1",
        firstName: "Ada",
        lastName: "Lovelace",
        position: "PM",
        connectionStatus: "Invite sent",
        sentAt: null,
      },
    ],
  });
  assert.equal(undo?.type, "restore");
  if (undo && undo.type === "restore") {
    assert.deepEqual(undo.removeDraftIds, ["draft-1"]);
    assert.equal(undo.restoreSuggestions?.[0]?.status, "pending");
    assert.equal(undo.contactUndos?.[0]?.id, "contact-1");
  }
});

test("an unchanged card has nothing to undo", () => {
  const card = snap();
  assert.equal(undoFor(card, card), null);
});

function snap(patch: Partial<CardSnap> = {}): CardSnap {
  return {
    id: "card-1",
    fields: { company: "Acme Corp", nextStep: "Research company", stage: "Lead" },
    steps: [],
    touchIds: [],
    postingIds: [],
    postings: [],
    feedbackIds: [],
    roundIds: [],
    ...patch,
  };
}

test("an edited contact keeps their old fields in the undo", () => {
  const before = { firstName: "https://www.linkedin.com/in/kai-r-4f2c9d1e7/", lastName: "", title: null, company: null, companyId: null, email: null, relationship: "other" };
  const undo = withNotes(null, "card-1", {
    ...emptyMcpNotes(),
    people: [{ personId: "p1", created: false, linkId: null, linkCreated: false, status: "Invite sent", title: null, before }],
  });
  assert.equal(undo?.type, "restore");
  if (undo && undo.type === "restore") assert.deepEqual(undo.personUndos?.[0]?.before, before);
});

test("a contact change with no card is still undoable", () => {
  const person = { personId: "p1", created: false, linkId: null, linkCreated: false, status: "Connected", title: "CTO" };
  const undo = withNotes(null, "", { ...emptyMcpNotes(), people: [person] });
  assert.equal(undo?.type, "restore");
  assert.equal(withNotes(null, null, { ...emptyMcpNotes(), people: [person] }), null);
});
