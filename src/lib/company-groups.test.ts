import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  COMPANY_FIELDS,
  SHARED_HOSTS,
  companyNameKey,
  domainKey,
  groupCompanies,
  pickCompanyValues,
  type GroupCard,
} from "./company-groups";

const MIGRATION = readFileSync(new URL("../../prisma/migrations/20261208000000_companies/migration.sql", import.meta.url), "utf8");

function card(id: string, fields: Partial<GroupCard> = {}): GroupCard {
  return {
    id,
    name: fields.company ?? id,
    company: id,
    website: null,
    aliases: [],
    hq: null,
    fundingRound: null,
    fundingAmount: null,
    investors: null,
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    ...fields,
  };
}

test("the migration uses the same shared host list", () => {
  const match = MIGRATION.match(/crm_domain[\s\S]*?unnest\(ARRAY\[([^\]]+)\]\)/);
  assert.ok(match, "host array not found in migration");
  const hosts = match[1].split(",").map((item) => item.trim().replace(/^'|'$/g, ""));
  assert.deepEqual(hosts, [...SHARED_HOSTS]);
});

test("the migration copies every company field", () => {
  for (const field of COMPANY_FIELDS) assert.ok(MIGRATION.includes(`r."${field}"`), field);
});

test("shared hosts are not a company domain", () => {
  assert.equal(domainKey("https://www.linkedin.com/company/acme"), null);
  assert.equal(domainKey("acme.github.io"), null);
  assert.equal(domainKey("https://jobs.lever.co/acme"), null);
  assert.equal(domainKey("https://acme.notion.site/jobs"), null);
  assert.equal(domainKey("not a site"), null);
  assert.equal(domainKey("https://www.Acme.com/about?x=1"), "acme.com");
  assert.equal(domainKey("acme.com:8080"), "acme.com");
  assert.equal(domainKey("https://lever.com"), "lever.com");
});

test("name keys drop legal suffixes and punctuation", () => {
  assert.equal(companyNameKey("Acme, Inc."), "acme");
  assert.equal(companyNameKey("ACME Corp"), "acme");
  assert.equal(companyNameKey("Paper Kite"), "paperkite");
  assert.equal(companyNameKey("Costco"), "costco");
  assert.equal(companyNameKey("Corporation Bank Corp"), "bank");
});

test("same domain is one company even when HQ differs", async () => {
  const { groups } = await groupCompanies([
    card("a", { website: "acme.com", hq: "Toronto" }),
    card("b", { company: "Acme Inc", website: "https://www.acme.com/careers", hq: "Toronto, ON" }),
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].cardIds, ["a", "b"]);
});

test("same name with different domains stays separate and is reported", async () => {
  const { groups, report } = await groupCompanies([
    card("a", { company: "Acme", website: "acme.com" }),
    card("b", { company: "Acme", website: "acme.io" }),
  ]);
  assert.equal(groups.length, 2);
  assert.deepEqual(report.sameNameDifferentDomains, [{ name: "Acme", domains: ["acme.com", "acme.io"] }]);
});

test("a card without a domain joins the one domain company with its name or alias", async () => {
  const { groups } = await groupCompanies([
    card("a", { company: "Acme", website: "acme.com", aliases: ["Acme Labs"] }),
    card("b", { company: "Acme Labs" }),
    card("c", { company: "ACME inc", website: "https://linkedin.com/company/acme" }),
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].cardIds, ["a", "b", "c"]);
});

test("a name match is blocked by conflicting HQ, funding or investors", async () => {
  const { groups, report } = await groupCompanies([
    card("a", { company: "Acme", website: "acme.com", hq: "Toronto" }),
    card("b", { company: "Acme", hq: "Paris" }),
  ]);
  assert.equal(groups.length, 2);
  assert.equal(report.blockedByConflict.length, 1);
  assert.equal(report.blockedByConflict[0].id, "b");
});

test("an empty value never counts as a conflict", async () => {
  const { groups } = await groupCompanies([card("a", { company: "Acme", website: "acme.com", hq: "Toronto" }), card("b", { company: "Acme" })]);
  assert.equal(groups.length, 1);
});

test("a name matching two domain companies stays on its own", async () => {
  const { groups, report } = await groupCompanies([
    card("a", { company: "Acme", website: "acme.com" }),
    card("b", { company: "Acme", website: "acme.io" }),
    card("c", { company: "Acme" }),
  ]);
  assert.equal(groups.length, 3);
  assert.deepEqual(report.ambiguousName.map((item) => item.id), ["c"]);
});

test("name-only cards that conflict are split, one company each", async () => {
  const { groups } = await groupCompanies([
    card("a", { company: "Nova", investors: "YC" }),
    card("b", { company: "Nova", investors: "Sequoia" }),
    card("c", { company: "nova" }),
  ]);
  assert.equal(groups.length, 3);
});

test("cards with an empty company are named after the card and reported", async () => {
  const { groups, report } = await groupCompanies([card("a", { company: null, name: "Stripe / Senior PM" })]);
  assert.equal(groups[0].name, "Stripe / Senior PM");
  assert.deepEqual(report.emptyNameCards, [{ id: "a", name: "Stripe / Senior PM" }]);
});

test("shared host cards are reported", async () => {
  const { report } = await groupCompanies([card("a", { website: "https://acme.github.io" })]);
  assert.deepEqual(report.sharedHostCards, [{ id: "a", name: "a", host: "acme.github.io" }]);
});

test("company ids are stable for a group key", async () => {
  const one = await groupCompanies([card("a", { website: "acme.com" })]);
  const two = await groupCompanies([card("z", { website: "acme.com" })]);
  assert.equal(one.groups[0].id, two.groups[0].id);
  assert.match(one.groups[0].id, /^co_[0-9a-f]{22}$/);
});

test("the newest card's value wins and conflicts are listed", () => {
  const { values, conflicts } = pickCompanyValues(
    [
      { id: "a", updatedAt: new Date("2026-01-01"), employees: "50", hq: "Toronto" },
      { id: "b", updatedAt: new Date("2026-06-01"), employees: "80", hq: null },
    ],
    ["employees", "hq"],
  );
  assert.equal(values.employees, "80");
  assert.equal(values.hq, "Toronto");
  assert.deepEqual(conflicts, [{ field: "employees", values: ["80", "50"] }]);
});
