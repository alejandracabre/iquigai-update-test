import assert from "node:assert/strict";
import test from "node:test";
import { plainActionError, plainEnrichError, plainSyncError } from "./sync-error";

test("an invalid AI key is said in plain words", () => {
  const error = new Error('401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}');
  Object.assign(error, { status: 401 });
  assert.equal(plainSyncError(error), "AI key was rejected");
});

test("a missing AI key is said in plain words", () => {
  const previous = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    assert.equal(plainSyncError(new Error("ANTHROPIC_API_KEY is not set")), "AI key missing");
  } finally {
    if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = previous;
  }
});

test("a card error keeps a short database reason", () => {
  assert.equal(plainActionError(new Error("The column JourneyStep.note does not exist"), "Couldn't load the journey."), "The column JourneyStep.note does not exist");
  assert.equal(plainActionError(new Error("postgres://user:secret@host/db"), "Couldn't load this card."), "Couldn't load this card.");
});

test("an enrichment timeout is said once, in plain words", () => {
  assert.equal(plainEnrichError(new Error("The operation was aborted")), "Took too long, try again");
  const timeout = new Error("FUNCTION_INVOCATION_TIMEOUT");
  Object.assign(timeout, { status: 504 });
  assert.equal(plainEnrichError(timeout), "Vercel timeout");
});

test("an enrichment failure keeps the provider reason", () => {
  const error = new Error('400 {"type":"error","error":{"type":"invalid_request_error","message":"tools.0.type is invalid"}}');
  Object.assign(error, { status: 400 });
  assert.equal(plainEnrichError(error), "tools.0.type is invalid");
});

test("a broken AI key header is said without the key", () => {
  const error = new Error('Headers.append: "Bearer label\\nsk-ant-test-token" is an invalid header value.');
  assert.equal(plainSyncError(error), "The AI key has an extra line in it. Paste the key on its own.");
});

test("a timeout says to try again", () => {
  assert.equal(plainSyncError(new Error("The operation was aborted")), "Gmail took too long, try again");
  assert.equal(plainSyncError(new Error("The operation was aborted"), "calendar"), "Calendar took too long, try again");
});
