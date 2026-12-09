import assert from "node:assert/strict";
import test from "node:test";
import type { Company } from "@/generated/prisma/client";
import { COMPANY_FIELDS } from "./company-groups";
import { cardView, mergeFieldMeta, splitCardPatch } from "./company-view";

function company(fields: Partial<Company> = {}): Company {
  const empty = Object.fromEntries(COMPANY_FIELDS.map((field) => [field, null]));
  return {
    ...empty,
    id: "co_1",
    name: "Acme",
    nameKey: "acme",
    domain: "acme.com",
    aliases: "[]",
    fieldMeta: "{}",
    createdAt: new Date("2026-12-01"),
    updatedAt: new Date("2026-12-01"),
    ...fields,
  } as Company;
}

test("company fields go to the company, card fields stay on the card", () => {
  const { card, company: org } = splitCardPatch({ stage: "Applied", website: "https://www.acme.com/jobs", hq: "Toronto", notes: "hi" });
  assert.deepEqual(card, { stage: "Applied", notes: "hi" });
  assert.deepEqual(org, { website: "https://www.acme.com/jobs", domain: "acme.com", hq: "Toronto" });
});

test("renaming the company sets its name key, an empty name is ignored", () => {
  assert.deepEqual(splitCardPatch({ company: " Acme, Inc. " }).company, { name: "Acme, Inc.", nameKey: "acme" });
  assert.deepEqual(splitCardPatch({ company: "  " }).company, {});
});

test("a shared host website clears the domain", () => {
  assert.equal(splitCardPatch({ website: "https://acme.notion.site" }).company.domain, null);
});

test("field notes are split by owner and merged back", () => {
  const { card, company: org } = splitCardPatch({ fieldMeta: JSON.stringify({ hq: { source: "ai" }, role: { source: "me" } }) });
  assert.equal(card.fieldMeta, JSON.stringify({ role: { source: "me" } }));
  assert.equal(org.fieldMeta, JSON.stringify({ hq: { source: "ai" } }));
  assert.equal(mergeFieldMeta(card.fieldMeta as string, org.fieldMeta as string), JSON.stringify({ role: { source: "me" }, hq: { source: "ai" } }));
});

test("stale notes on the wrong side are ignored when merging", () => {
  const merged = mergeFieldMeta(JSON.stringify({ hq: "old" }), JSON.stringify({ role: "old", hq: "new" }));
  assert.deepEqual(JSON.parse(merged), { hq: "new" });
});

test("an edit on one card shows on every card at that company", () => {
  const shared = company({ hq: "Toronto" });
  const a = cardView({ id: "a", name: "PM", fieldMeta: "{}", org: shared });
  const b = cardView({ id: "b", name: "Senior PM", fieldMeta: "{}", org: shared });
  const { company: patch } = splitCardPatch({ hq: "Montreal" });
  const updated = { ...shared, ...patch } as Company;
  assert.equal(cardView({ id: "a", name: a.name, fieldMeta: "{}", org: updated }).hq, "Montreal");
  assert.equal(cardView({ id: "b", name: b.name, fieldMeta: "{}", org: updated }).hq, "Montreal");
  assert.equal(b.company, "Acme");
  assert.equal(b.companyId, "co_1");
});

test("Enrich writes the company LinkedIn and its source to the Company", async () => {
  const { isEnrichField } = await import("./enrich");
  assert.equal(isEnrichField("companyLinkedin"), true);
  const meta = JSON.stringify({ companyLinkedin: { source: "https://www.linkedin.com/company/acme", at: "2026-12-08T00:00:00.000Z" }, role: { source: "x", at: "y" } });
  const { card, company } = splitCardPatch({ companyLinkedin: "https://www.linkedin.com/company/acme", fieldMeta: meta });
  assert.equal(company.companyLinkedin, "https://www.linkedin.com/company/acme");
  assert.equal("companyLinkedin" in card, false);
  assert.match(String(company.fieldMeta), /companyLinkedin/);
  assert.doesNotMatch(String(card.fieldMeta), /companyLinkedin/);
});
