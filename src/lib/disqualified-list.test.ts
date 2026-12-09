import assert from "node:assert/strict";
import test from "node:test";
import { disqualifiedReasonOptions, disqualifiedRows, filterDisqualified } from "./disqualified-list";

const records = [
  { id: "old", pipeline: "job", company: "Acme", name: "Acme", role: "Senior PM", disqualifiedAt: "2026-11-01T12:00:00.000Z" },
  { id: "new", pipeline: "job", company: null, name: "Northwind", role: "Staff PM", disqualifiedAt: "2026-12-03T12:00:00.000Z" },
  { id: "open", pipeline: "job", company: "Example Co", name: "Example Co", role: "PM", disqualifiedAt: null },
  { id: "frac", pipeline: "fractional", company: "Harbor", name: "Harbor", role: "Advisor", disqualifiedAt: "2026-12-02T12:00:00.000Z" },
];

const feedback = [
  { recordId: "old", verdict: "bad", reasons: '["Too junior"]', source: "manual", createdAt: "2026-11-01T12:00:00.000Z" },
  { recordId: "new", verdict: "good", reasons: '["Strong match"]', source: "manual", createdAt: "2026-12-01T12:00:00.000Z" },
  { recordId: "new", verdict: "bad", reasons: '["Not remote"]', source: "gmail", createdAt: "2026-12-02T12:00:00.000Z" },
  { recordId: "new", verdict: "bad", reasons: '["Comp too low","Not remote"]', source: "agent", createdAt: "2026-12-03T12:00:00.000Z" },
  { recordId: "frac", verdict: "bad", reasons: '["Wants full-time hire"]', source: "manual", createdAt: "2026-12-02T12:00:00.000Z" },
];

test("disqualified leads are newest first and keep the latest bad reason", () => {
  const rows = disqualifiedRows(records, feedback, "job");
  assert.deepEqual(
    rows.map((row) => row.id),
    ["new", "old"],
  );
  assert.equal(rows[0]?.company, "Northwind");
  assert.deepEqual(rows[0]?.reasons, ["Comp too low", "Not remote"]);
  assert.equal(rows[0]?.source, "agent");
  assert.equal(rows[1]?.source, "manual");
});

test("another pipeline stays out, and a lead with no bad note is still listed", () => {
  const rows = disqualifiedRows(
    [...records, { id: "bare", pipeline: "job", company: "Bare Co", name: "Bare Co", role: "", disqualifiedAt: "2026-10-01T12:00:00.000Z" }],
    feedback,
    "job",
  );
  assert.equal(rows.some((row) => row.id === "frac"), false);
  const bare = rows.find((row) => row.id === "bare");
  assert.deepEqual(bare?.reasons, []);
  assert.equal(bare?.source, "unknown");
  assert.equal(bare?.role, "");
});

test("the reason filter keeps matching leads and the option list is sorted", () => {
  const rows = disqualifiedRows(records, feedback, "all");
  assert.deepEqual(filterDisqualified(rows, "Not remote").map((row) => row.id), ["new"]);
  assert.deepEqual(filterDisqualified(rows, "all").map((row) => row.id), ["new", "frac", "old"]);
  assert.deepEqual(disqualifiedReasonOptions(rows), ["Comp too low", "Not remote", "Too junior", "Wants full-time hire"]);
});
