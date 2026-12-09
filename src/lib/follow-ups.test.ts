import assert from "node:assert/strict";
import test from "node:test";
import { dueItems, directionFor, type FollowRecord, type FollowRule } from "./follow-ups";

const now = new Date("2026-12-01T17:00:00.000Z");

function record(patch: Partial<FollowRecord> & Pick<FollowRecord, "id" | "stage">): FollowRecord {
  return {
    pipeline: "job",
    step: null,
    name: patch.id,
    company: patch.id,
    firstContactDate: null,
    stageEnteredAt: null,
    nextStepDate: null,
    createdAt: new Date("2026-11-01T17:00:00.000Z"),
    touches: [],
    rounds: [],
    contacts: [],
    ...patch,
  };
}

const rules: FollowRule[] = [
  { id: "applied", pipeline: "job", stage: "Applied", step: null, basedOn: "stage_entered", days: 10, message: "No reply in 10 days", guard: "no_reply", active: true },
  { id: "progress", pipeline: "job", stage: "In progress", step: null, basedOn: "last_in", days: 2, message: "No answer for 2 days", guard: "no_answer", active: true },
  { id: "thanks", pipeline: "job", stage: "In progress", step: null, basedOn: "interview", days: 1, message: "Thank-you note", guard: null, active: true },
  { id: "after", pipeline: "job", stage: "In progress", step: null, basedOn: "interview", days: 5, message: "No news 5 days after the interview", guard: "no_reply", active: true },
  { id: "offer", pipeline: "job", stage: "Offer", step: null, basedOn: "last_in", days: 2, message: "2 days since their message", guard: null, active: true },
  { id: "nudge7", pipeline: "fractional", stage: "Contacted", step: null, basedOn: "last_out", days: 7, message: "No reply in 7 days", guard: "no_reply", active: true },
  { id: "nudge14", pipeline: "fractional", stage: "Contacted", step: null, basedOn: "last_out", days: 14, message: "Second nudge, 14 days with no reply", guard: "no_reply", active: true },
  { id: "frac", pipeline: "fractional", stage: "In progress", step: null, basedOn: "last_in", days: 5, message: "5 days since their message", guard: "no_answer", active: true },
  { id: "fee", pipeline: "fractional", stage: "In progress", step: "Fee negotiation", basedOn: "last_out", days: 3, message: "3 days since my message", guard: "no_reply", active: true },
  { id: "later", pipeline: "fractional", stage: "In progress", step: "Contact later", basedOn: "next_step", days: 0, message: "Contact later", guard: null, active: true },
];

test("sent mail is out and a reply or interview is in", () => {
  assert.equal(directionFor("linkedin", "Messaged on LinkedIn"), "out");
  assert.equal(directionFor("email", "They replied"), "in");
  assert.equal(directionFor("meeting", "Interview"), "in");
  assert.equal(directionFor("email", "Rejection note"), "in");
  assert.equal(directionFor("other", "Note"), "out");
});

test("an application with no reply is overdue after 10 days", () => {
  const items = dueItems(
    [record({ id: "Acme", stage: "Applied", stageEnteredAt: new Date("2026-11-01T17:00:00.000Z") })],
    rules,
    [],
    now,
  );
  assert.equal(items.length, 1);
  assert.equal(items[0]?.bucket, "overdue");
  assert.equal(items[0]?.why, "No reply in 10 days");
});

test("a reply clears the application follow-up", () => {
  const items = dueItems(
    [
      record({
        id: "Acme",
        stage: "Applied",
        stageEnteredAt: new Date("2026-11-01T17:00:00.000Z"),
        touches: [{ id: "t1", date: new Date("2026-11-20T17:00:00.000Z"), direction: "in" }],
      }),
    ],
    rules,
    [],
    now,
  );
  assert.equal(items.length, 0);
});

test("in progress waits until their message has no answer", () => {
  const waiting = dueItems(
    [
      record({
        id: "Acme",
        stage: "In progress",
        touches: [{ id: "t1", date: new Date("2026-11-28T17:00:00.000Z"), direction: "in" }],
      }),
    ],
    rules,
    [],
    now,
  );
  assert.equal(waiting[0]?.why, "No answer for 2 days");
  const answered = dueItems(
    [
      record({
        id: "Acme",
        stage: "In progress",
        touches: [
          { id: "t1", date: new Date("2026-11-28T17:00:00.000Z"), direction: "in" },
          { id: "t2", date: new Date("2026-11-29T17:00:00.000Z"), direction: "out" },
        ],
      }),
    ],
    rules,
    [],
    now,
  );
  assert.equal(answered.length, 0);
});

test("two interviews leave one thank-you note, for the latest round", () => {
  const items = dueItems(
    [
      record({
        id: "Roadmap",
        stage: "In progress",
        rounds: [
          { id: "r1", date: new Date("2026-11-20T17:00:00.000Z"), status: "done" },
          { id: "r2", date: new Date("2026-11-30T17:00:00.000Z"), status: "done" },
        ],
      }),
    ],
    rules,
    [],
    now,
  );
  const thanks = items.filter((item) => item.why === "Thank-you note");
  assert.equal(thanks.length, 1);
  assert.equal(thanks[0]?.basisKey, "r2");
});

test("thank-you comes before the later interview follow-up", () => {
  const row = record({
    id: "Roadmap",
    stage: "In progress",
    step: "Hiring manager",
    rounds: [{ id: "r1", date: new Date("2026-11-30T17:00:00.000Z"), status: "done" }],
  });
  const first = dueItems([row], rules, [], now);
  assert.equal(first.length, 1);
  assert.equal(first[0]?.why, "Thank-you note");
  assert.equal(first[0]?.bucket, "today");
  const next = dueItems([row], rules, [{ recordId: "Roadmap", ruleId: "thanks", basisKey: "r1", doneAt: now, snoozeUntil: null }], now);
  assert.equal(next[0]?.why, "No news 5 days after the interview");
  assert.equal(next[0]?.bucket, "week");
});

test("the second nudge waits until the first is done", () => {
  const row = record({
    id: "North",
    pipeline: "fractional",
    stage: "Contacted",
    contacts: [{ id: "c1", sentAt: new Date("2026-11-01T17:00:00.000Z") }],
  });
  const first = dueItems([row], rules, [], now);
  assert.equal(first.length, 1);
  assert.equal(first[0]?.why, "No reply in 7 days");
  const second = dueItems(
    [row],
    rules,
    [{ recordId: "North", ruleId: "nudge7", basisKey: "contact:c1", doneAt: now, snoozeUntil: null }],
    now,
  );
  assert.equal(second[0]?.why, "Second nudge, 14 days with no reply");
});

test("snooze moves an overdue item into this week", () => {
  const items = dueItems(
    [record({ id: "Acme", stage: "Applied", stageEnteredAt: new Date("2026-11-01T17:00:00.000Z") })],
    rules,
    [{ recordId: "Acme", ruleId: "applied", basisKey: "Applied:2026-11-01", doneAt: null, snoozeUntil: new Date("2026-12-03T17:00:00.000Z") }],
    now,
  );
  assert.equal(items[0]?.bucket, "week");
});

test("contact later uses the date on the card", () => {
  const later = dueItems(
    [
      record({
        id: "Brightledger",
        pipeline: "fractional",
        stage: "In progress",
        step: "Contact later",
        nextStepDate: new Date("2027-01-05T17:00:00.000Z"),
      }),
    ],
    rules,
    [],
    now,
  );
  assert.equal(later.length, 0);
  const due = dueItems(
    [
      record({
        id: "Brightledger",
        pipeline: "fractional",
        stage: "In progress",
        step: "Contact later",
        nextStepDate: new Date("2026-12-01T17:00:00.000Z"),
      }),
    ],
    rules,
    [],
    now,
  );
  assert.equal(due[0]?.bucket, "today");
  assert.equal(due[0]?.why, "Contact later");
});

test("fee negotiation is 3 days after my message", () => {
  const items = dueItems(
    [
      record({
        id: "Roadmap Inc",
        pipeline: "fractional",
        stage: "In progress",
        step: "Fee negotiation",
        touches: [{ id: "t1", date: new Date("2026-11-27T17:00:00.000Z"), direction: "out" }],
      }),
    ],
    rules,
    [],
    now,
  );
  assert.equal(items[0]?.why, "3 days since my message");
  assert.equal(items[0]?.bucket, "overdue");
});

test("a move note does not reset the follow-up clock", () => {
  const items = dueItems(
    [
      record({
        id: "Acme",
        pipeline: "fractional",
        stage: "Contacted",
        stageEnteredAt: new Date("2026-11-01T17:00:00.000Z"),
        touches: [{ id: "move", date: new Date("2026-12-01T15:00:00.000Z"), direction: "out", log: true }],
      }),
    ],
    rules,
    [],
    now,
  );
  const nudge = items.find((item) => item.ruleId === "nudge7");
  assert.ok(nudge);
  assert.notEqual(nudge.basisKey, "move");
  assert.equal(nudge.bucket, "overdue");
});

test("closed and declined records stay off Today", () => {
  const items = dueItems(
    [
      record({ id: "Old", stage: "Discarded", stageEnteredAt: new Date("2026-10-01T17:00:00.000Z") }),
      record({ id: "Offer", stage: "Offer", step: "Declined", touches: [{ id: "t1", date: new Date("2026-11-01T17:00:00.000Z"), direction: "in" }] }),
    ],
    rules,
    [],
    now,
  );
  assert.equal(items.length, 0);
});

test("overdue is listed before today and this week", () => {
  const items = dueItems(
    [
      record({ id: "Soon", stage: "Applied", stageEnteredAt: new Date("2026-11-24T17:00:00.000Z") }),
      record({ id: "Late", stage: "Applied", stageEnteredAt: new Date("2026-11-01T17:00:00.000Z") }),
      record({ id: "Now", stage: "Applied", stageEnteredAt: new Date("2026-11-21T17:00:00.000Z") }),
    ],
    rules,
    [],
    now,
  );
  assert.deepEqual(
    items.map((item) => item.bucket),
    ["overdue", "today", "week"],
  );
});
