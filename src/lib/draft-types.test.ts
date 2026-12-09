import assert from "node:assert/strict";
import test from "node:test";
import { DRAFT_TYPES, KIND_TO_TYPE, SAVE_DRAFT_KINDS, confirmCount, draftTypesFor, isDraftType, isEmailDraft } from "./draft-types";

test("job cards offer CV and cover letter, not proposal", () => {
  const types = draftTypesFor("job");
  assert.ok(types.includes("tailored_cv"));
  assert.ok(types.includes("cover_letter"));
  assert.ok(!types.includes("proposal"));
});

test("fractional cards offer proposal, not CV or cover letter", () => {
  const types = draftTypesFor("fractional");
  assert.ok(types.includes("proposal"));
  assert.ok(!types.includes("tailored_cv"));
  assert.ok(!types.includes("cover_letter"));
});

test("both pipelines share email, LinkedIn and thank you drafts", () => {
  for (const pipeline of ["job", "fractional"] as const) {
    for (const type of ["email_first_touch", "email_follow_up", "linkedin_message", "thank_you"] as const) {
      assert.ok(draftTypesFor(pipeline).includes(type), `${pipeline} ${type}`);
    }
  }
});

test("every save_draft kind maps to a known draft type", () => {
  for (const kind of SAVE_DRAFT_KINDS) assert.ok(isDraftType(KIND_TO_TYPE[kind]), kind);
  assert.deepEqual(new Set(Object.values(KIND_TO_TYPE)), new Set(DRAFT_TYPES));
});

test("only email drafts can go to Gmail drafts", () => {
  assert.equal(isEmailDraft("email_first_touch"), true);
  assert.equal(isEmailDraft("thank_you"), true);
  assert.equal(isEmailDraft("tailored_cv"), false);
  assert.equal(isEmailDraft("linkedin_message"), false);
});

test("confirm markers are counted", () => {
  assert.equal(confirmCount("Led [confirm: team size] PMs and [CONFIRM: revenue]."), 2);
  assert.equal(confirmCount("Nothing to check."), 0);
});
