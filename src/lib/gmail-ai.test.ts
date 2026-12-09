import assert from "node:assert/strict";
import test from "node:test";
import { emailVoiceSystem, firstTouchSystem } from "./gmail-ai";

test("mail prompts use the owner name, or a neutral voice when it is empty", () => {
  for (const prompt of [emailVoiceSystem(""), emailVoiceSystem("   "), firstTouchSystem("")]) {
    assert.match(prompt, /a neutral voice/);
    assert.equal(prompt.includes("Sam Example"), false);
    assert.equal(prompt.includes("the user"), false);
  }
  assert.match(emailVoiceSystem("Sam"), /in Sam's voice/);
  assert.match(firstTouchSystem(" Sam "), /in Sam's voice/);
  assert.equal(emailVoiceSystem("Sam").includes("a neutral voice"), false);
});
