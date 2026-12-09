import assert from "node:assert/strict";
import test from "node:test";
import { aiPill, googlePill } from "./header-status";

const now = new Date("2026-12-07T12:00:00.000Z");
const later = new Date("2027-03-01T00:00:00.000Z");
const days = (count: number) => new Date(now.getTime() - count * 86_400_000);

test("the AI pill is red until a connection is used", () => {
  assert.equal(aiPill([], now), "not_connected");
  assert.equal(aiPill([{ lastUsedAt: null, revokedAt: null, expiresAt: later }], now), "not_connected");
});

test("the AI pill is green when a live connection was used in the last 30 days", () => {
  assert.equal(aiPill([{ lastUsedAt: days(2), revokedAt: null, expiresAt: later }], now), "connected");
  assert.equal(aiPill([{ lastUsedAt: days(45), revokedAt: null, expiresAt: later }], now), "not_connected");
  assert.equal(aiPill([{ lastUsedAt: days(2), revokedAt: days(1), expiresAt: later }], now), "not_connected");
  assert.equal(aiPill([{ lastUsedAt: days(2), revokedAt: null, expiresAt: days(1) }], now), "not_connected");
});

test("the Google pill is gray when not configured, red only when configured and broken", () => {
  assert.equal(googlePill({ configured: false, connected: true, broken: true }), "optional");
  assert.equal(googlePill({ configured: true, connected: true, broken: false }), "connected");
  assert.equal(googlePill({ configured: true, connected: true, broken: true }), "disconnected");
  assert.equal(googlePill({ configured: true, connected: false, broken: false }), "disconnected");
});
