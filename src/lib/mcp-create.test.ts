import assert from "node:assert/strict";
import test from "node:test";
import { planCreateRecord, type CreateCard } from "./mcp-create";

const open = card({ id: "open-1", stage: "Lead", company: "Northwind", website: "https://northwind.com" });
const discarded = card({
  id: "closed-1",
  stage: "Discarded",
  company: "Fabrikam",
  website: "https://fabrikam.com",
  closedReason: "Not a fit",
  stageEnteredAt: "2026-12-01T16:00:00.000Z",
});
const disqualified = card({
  id: "dq-1",
  stage: "Lead",
  company: "Contoso",
  companyLinkedin: "https://www.linkedin.com/company/contoso",
  disqualifiedAt: "2026-12-02T16:00:00.000Z",
  closedReason: "Too junior",
});

test("an open card match is returned instead of creating another", () => {
  const plan = planCreateRecord({ forceNew: false, company: "Northwind Inc", website: null, linkedin: null }, [open, discarded]);
  assert.equal(plan.action, "match_open");
  if (plan.action === "match_open") assert.equal(plan.card.id, "open-1");
});

test("a discarded or disqualified match creates nothing", () => {
  const bySite = planCreateRecord({ forceNew: false, company: "Other", website: "https://www.fabrikam.com", linkedin: null }, [open, discarded]);
  assert.equal(bySite.action, "match_closed");
  if (bySite.action === "match_closed") {
    assert.equal(bySite.card.id, "closed-1");
    assert.equal(bySite.card.closedReason, "Not a fit");
    assert.equal(bySite.card.stageEnteredAt, "2026-12-01T16:00:00.000Z");
  }
  const byLinkedIn = planCreateRecord(
    { forceNew: false, company: "Other", website: null, linkedin: "https://www.linkedin.com/company/contoso/" },
    [disqualified],
  );
  assert.equal(byLinkedIn.action, "match_closed");
  if (byLinkedIn.action === "match_closed") assert.equal(byLinkedIn.card.disqualifiedAt, "2026-12-02T16:00:00.000Z");
});

test("an alias matches the same way as the company name", () => {
  const aliased = card({ id: "alias-1", stage: "Applied", company: "Other", aliases: ["Northwind"] });
  const plan = planCreateRecord({ forceNew: false, company: "Northwind", website: null, linkedin: null }, [aliased]);
  assert.equal(plan.action, "match_open");
  if (plan.action === "match_open") assert.equal(plan.card.id, "alias-1");
});

test("force_new creates a card even when a match exists", () => {
  const plan = planCreateRecord({ forceNew: true, company: "Northwind", website: "https://northwind.com", linkedin: null }, [open]);
  assert.equal(plan.action, "create");
});

test("an open card wins when a closed card shares the name", () => {
  const alsoClosed = card({ id: "old", stage: "Discarded", company: "Northwind", closedReason: "Timing" });
  const plan = planCreateRecord({ forceNew: false, company: "Northwind", website: null, linkedin: null }, [alsoClosed, open]);
  assert.equal(plan.action, "match_open");
  if (plan.action === "match_open") assert.equal(plan.card.id, "open-1");
});

function card(overrides: Partial<CreateCard> & Pick<CreateCard, "id" | "stage"> & { company: string }): CreateCard {
  return {
    name: overrides.company,
    website: null,
    companyLinkedin: null,
    aliases: [],
    closedReason: null,
    disqualifiedAt: null,
    stageEnteredAt: null,
    ...overrides,
  };
}
