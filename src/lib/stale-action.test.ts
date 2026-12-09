import assert from "node:assert/strict";
import test from "node:test";
import { isStaleServerAction, shouldReloadStaleLogin } from "./stale-action";

test("a missing server action is the stale login failure", () => {
  assert.equal(isStaleServerAction({ name: "UnrecognizedActionError", message: "nope" }), true);
  assert.equal(
    isStaleServerAction({
      name: "Error",
      message: 'Failed to find Server Action "abc". This request might be from an older or newer deployment.',
    }),
    true,
  );
  assert.equal(
    isStaleServerAction({
      name: "Error",
      message: 'Server Action "abc" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action',
    }),
    true,
  );
  assert.equal(isStaleServerAction({ name: "Error", message: "That password is not right." }), false);
});

test("login reloads a stale action once, then waits", () => {
  const now = 1_000_000;
  assert.equal(shouldReloadStaleLogin(now, null), true);
  assert.equal(shouldReloadStaleLogin(now, now - 1_000), false);
  assert.equal(shouldReloadStaleLogin(now, now - 15_000), true);
  assert.equal(shouldReloadStaleLogin(now, Number.NaN), true);
});
