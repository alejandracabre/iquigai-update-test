import assert from "node:assert/strict";
import test from "node:test";
import { mcpChangeNotice, mcpUpdateLabel } from "./mcp-changes";

const rows = [
  { createdAt: "2026-12-04T20:00:00.000Z", connectionName: "Claude", recordId: "card-1" },
  { createdAt: "2026-12-04T20:05:00.000Z", connectionName: "Claude", recordId: "card-2" },
  { createdAt: "2026-12-04T20:05:00.000Z", connectionName: "Claude", recordId: "card-2" },
];

test("the first check remembers the latest change and does not toast old writes", () => {
  const notice = mcpChangeNotice(rows, null);
  assert.equal(notice.changedAt, "2026-12-04T20:05:00.000Z");
  assert.equal(notice.count, 0);
  assert.deepEqual(notice.ids, []);
});

test("a later check counts each changed card once", () => {
  const notice = mcpChangeNotice(rows, "2026-12-04T20:00:00.000Z");
  assert.equal(notice.count, 1);
  assert.deepEqual(notice.ids, ["card-2"]);
  assert.equal(notice.name, "Claude");
  assert.equal(mcpUpdateLabel(notice.name, notice.count), "Claude updated 1 card.");
  assert.equal(mcpUpdateLabel("Claude", 12), "Claude updated 12 cards.");
});

test("nothing new leaves the count at zero", () => {
  const notice = mcpChangeNotice(rows, "2026-12-04T20:05:00.000Z");
  assert.equal(notice.count, 0);
  assert.deepEqual(notice.ids, []);
});
