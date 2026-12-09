import assert from "node:assert/strict";
import test from "node:test";
import { draftHandoff, handoffPrompt } from "./ai-handoff";
import { DRAFT_TYPES, KIND_TO_TYPE } from "./draft-types";

test("the handoff prompt names the card and the tool", () => {
  const enrich = handoffPrompt("enrich", { company: "Northwind", ids: ["card-1"] });
  assert.match(enrich, /enrich_record/);
  assert.match(enrich, /card-1/);
  assert.match(enrich, /only the fields listed as missing/);
  const draft = handoffPrompt("first touch", { company: "Northwind", recordId: "card-1" });
  assert.match(draft, /save_draft/);
  assert.match(draft, /first touch/);
  assert.match(draft, /Do not send it/);
  const score = handoffPrompt("lead", { company: "Northwind", recordId: "card-1" });
  assert.match(score, /set_lead_score/);
});

test("every draft type has a save_draft prompt with a valid kind", () => {
  for (const type of DRAFT_TYPES) {
    const text = draftHandoff(type, { recordId: "card-1", company: "Northwind", contact: "Ana" });
    const kind = text.match(/kind "([^"]+)"/)?.[1] ?? "";
    assert.equal(KIND_TO_TYPE[kind as keyof typeof KIND_TO_TYPE], type, type);
    assert.match(text, /Do not send it/);
    assert.doesNotMatch(text, /\u2014/);
  }
});

test("CV and cover letter prompts use the Master CV only and mark gaps", () => {
  for (const type of ["tailored_cv", "cover_letter"] as const) {
    const text = draftHandoff(type, { recordId: "card-1", company: "Northwind", role: "Senior PM" });
    assert.match(text, /get_anti_cv/);
    assert.match(text, /\[confirm:/);
    assert.match(text, /Never paste or attach the Master CV/);
    assert.match(text, /Senior PM role at Northwind/);
  }
});
