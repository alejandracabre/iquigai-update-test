import assert from "node:assert/strict";
import test from "node:test";
import { plainActionError, plainEnrichError } from "./sync-error";
import { redactSecret, scrubLog } from "./redact";

test("a log line drops keys, bearer tokens, client secrets, and database passwords", () => {
  const line = redactSecret(
    "Headers.append: \"Bearer ya29.token\nsk-ant-test-token\" GOCSPX-test-secret postgres://user:secret@ep-example.neon.tech/crm",
  );
  assert.equal(line.includes("ya29.token"), false);
  assert.equal(line.includes("sk-ant-"), false);
  assert.equal(line.includes("GOCSPX"), false);
  assert.equal(line.includes("secret@"), false);
  assert.match(line, /Bearer \[token\]/);
  assert.match(line, /\[key\]/);
  assert.match(line, /\[secret\]/);
  assert.match(line, /postgres:\/\/\[redacted\]/);
});

test("request headers are not logged", () => {
  const logged = scrubLog({
    headers: { Authorization: "Bearer ya29.token", cookie: "crm_session=abc" },
    path: "/crm/api/google/check",
  });
  assert.deepEqual(logged, { headers: "[redacted]", path: "/crm/api/google/check" });
});

test("an error message does not keep a secret", () => {
  assert.equal(plainActionError(new Error("postgres://user:secret@host/db"), "Couldn't load this card."), "Couldn't load this card.");
  assert.equal(plainActionError(new Error("Lookup failed, GOCSPX-test-secret"), "Couldn't load this card."), "Lookup failed, [secret]");
  const provider = new Error('400 {"type":"error","error":{"type":"invalid_request_error","message":"bad sk-ant-test-token"}}');
  Object.assign(provider, { status: 400 });
  assert.equal(plainEnrichError(provider), "bad [key]");
});
