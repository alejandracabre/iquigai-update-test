import assert from "node:assert/strict";
import test from "node:test";
import { connectionRow, type StoredAttempts } from "./connection-status";

const empty: StoredAttempts = { syncAt: null, syncError: null, syncErrorAt: null, checkAt: null, checkError: null };

test("a passing test clears an older sync error", () => {
  const row = connectionRow({
    connected: true,
    configured: true,
    missingPermission: false,
    offline: "warn",
    idle: "warn",
    attempts: { ...empty, syncError: "Calendar access was not granted. Connect Google again.", checkAt: 20, checkError: null },
  });
  assert.deepEqual(row, { tone: "ok", error: null, source: "check" });
});

test("a newer failed sync wins over a passing test", () => {
  const row = connectionRow({
    connected: true,
    configured: true,
    missingPermission: false,
    offline: "warn",
    idle: "warn",
    attempts: { ...empty, syncAt: 10, syncError: "Mail sync did not finish. Try again.", syncErrorAt: 30, checkAt: 20, checkError: null },
  });
  assert.equal(row.tone, "bad");
  assert.equal(row.error, "Mail sync did not finish. Try again.");
  assert.equal(row.source, "sync");
});

test("a passing Google check is green even when a scope looks missing", () => {
  const row = connectionRow({
    connected: true,
    configured: true,
    missingPermission: true,
    offline: "bad",
    idle: "warn",
    attempts: { ...empty, checkAt: 5, checkError: null },
  });
  assert.equal(row.tone, "ok");
  assert.equal(row.error, null);
});

test("Google stays amber when no check has passed and a scope is missing", () => {
  const row = connectionRow({
    connected: true,
    configured: true,
    missingPermission: true,
    offline: "bad",
    idle: "warn",
    attempts: empty,
  });
  assert.equal(row.tone, "warn");
});
