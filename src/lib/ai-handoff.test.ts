import assert from "node:assert/strict";
import test from "node:test";
import { handoffPrompt } from "./ai-handoff";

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
