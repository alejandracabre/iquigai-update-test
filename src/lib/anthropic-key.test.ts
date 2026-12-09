import assert from "node:assert/strict";
import test from "node:test";
import { anthropicApiKey } from "./anthropic-key";

test("a labeled AI key uses the token line", () => {
  assert.equal(anthropicApiKey("ale crm antropic key\nsk-ant-test-token"), "sk-ant-test-token");
  assert.equal(anthropicApiKey("sk-ant-test-token"), "sk-ant-test-token");
  assert.equal(anthropicApiKey("  "), null);
  assert.equal(anthropicApiKey(undefined), null);
});
