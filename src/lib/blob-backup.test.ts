import assert from "node:assert/strict";
import test from "node:test";
import { backupUploadPlan } from "./blob-backup";
import { cronAuthorized } from "./cron-auth";

test("a store id uploads in private without a blob token", () => {
  const plan = backupUploadPlan({ BLOB_STORE_ID: "store_crm" });
  assert.equal(plan.ready, true);
  if (!plan.ready) return;
  assert.equal(plan.access, "private");
  assert.equal(plan.storeId, "store_crm");
  assert.equal(plan.token, undefined);
  assert.equal(backupUploadPlan({}).ready, false);
  const missing = backupUploadPlan({});
  assert.equal(missing.ready, false);
  if (!missing.ready) assert.equal(missing.reason.includes("token"), false);
});

test("the weekly cron rejects a missing or wrong secret", () => {
  assert.equal(cronAuthorized(undefined, "Bearer secret"), false);
  assert.equal(cronAuthorized("", "Bearer secret"), false);
  assert.equal(cronAuthorized("secret", null), false);
  assert.equal(cronAuthorized("secret", "Bearer other"), false);
  assert.equal(cronAuthorized("secret", "secret"), false);
  assert.equal(cronAuthorized("secret", "Bearer secret"), true);
});
