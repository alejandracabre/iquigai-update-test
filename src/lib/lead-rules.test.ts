import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_LEAD_RULES, likeLines, ruleBreach, suggestRules, type ExampleRow, type LeadFacts, type LeadRules } from "./lead-rules";

const rules: LeadRules = { ...DEFAULT_LEAD_RULES, minimumComp: 150000, employeesMin: 20 };

test("rules flag the skip list, title, and location without an employee cap", () => {
  assert.equal(breach({ role: "Senior Product Marketing Manager", remote: "yes" }), "Rule: product marketing");
  assert.equal(breach({ role: "Product Designer", remote: "yes" }), "Rule: product designer");
  assert.equal(breach({ role: "Senior Project Manager", remote: "yes" }), "Rule: project manager");
  assert.equal(breach({ role: "Product Owner", remote: "yes" }), "Rule: product owner only");
  assert.equal(breach({ role: "Senior Product Owner / Product Manager", remote: "yes" }), null);
  assert.equal(breach({ role: "Senior PM", company: "North Agency", remote: "yes" }), "Rule: agency");
  assert.equal(breach({ role: "Senior PM", industry: "Crypto", remote: "yes" }), "Rule: crypto");
  assert.equal(breach({ role: "PM", remote: "yes" }), "Rule: role must contain Senior, Staff, Principal, Lead, Group PM, Head of Product, Director of Product");
  assert.equal(breach({ role: "Group Product Manager", remote: "yes", hq: "Canada" }), null);
  assert.equal(breach({ role: "Senior PM", remote: "yes", hq: "New York" }), "Rule: location");
  assert.equal(breach({ role: "Senior PM", remote: "yes", hq: "New York", remotePolicy: "Hires in Canada" }), null);
  assert.equal(breach({ role: "Senior PM", remote: "onsite", hq: "Montreal" }), null);
  assert.equal(breach({ role: "Senior PM", remote: "onsite", hq: "Toronto" }), "Rule: location");
  assert.equal(breach({ role: "Senior PM", remote: "yes", employees: "8000" }, DEFAULT_LEAD_RULES), null);
  assert.equal(breach({ role: "", remote: "yes" }, DEFAULT_LEAD_RULES), null);
  assert.equal(DEFAULT_LEAD_RULES.autoDisqualify, false);
  assert.equal(DEFAULT_LEAD_RULES.employeesMax, null);
  assert.equal(DEFAULT_LEAD_RULES.hireProvince, "Quebec");
  assert.equal(DEFAULT_LEAD_RULES.provinceRule, true);
});

test("a posting that leaves out Quebec gets a province rule chip", () => {
  const posting = "This role is open to candidates in AB, BC or ON only.";
  assert.equal(breach({ role: "Senior PM", remote: "yes", hq: "Canada", posting }), "Rule: must hire in Quebec");
  assert.equal(
    breach({ role: "Senior PM", remote: "yes", remotePolicy: "Must be located in Ontario, British Columbia, or Alberta." }),
    "Rule: must hire in Quebec",
  );
  assert.equal(breach({ role: "Senior PM", remote: "yes", description: "Open across Canada, including Quebec." }), null);
  assert.equal(breach({ role: "Senior PM", remote: "yes", posting }, { ...DEFAULT_LEAD_RULES, provinceRule: false }), null);
});

test("a reason needs five uses in 60 days before it becomes a suggestion", () => {
  const now = new Date("2026-12-03T12:00:00.000Z");
  const rows = Array.from({ length: 5 }, (_, index) => bad("Not remote", `2026-11-${10 + index}`));
  rows.push(bad("Too junior", "2026-10-01"));
  const suggestions = suggestRules(rows, [], now);
  assert.deepEqual(suggestions.map((item) => item.key), ["Not remote"]);
  assert.equal(suggestRules(rows, ["Not remote"], now).length, 0);
});

test("what I like counts a group once it has three examples", () => {
  const rows = [good("Series A", "80"), good("Series A", "90"), badRow("Series A", "12")];
  assert.deepEqual(likeLines(rows), ["Series A: 2 of 3 good", "manual: 2 of 3 good"]);
});

function breach(patch: Partial<LeadFacts>, active: LeadRules = rules): string | null {
  return ruleBreach(
    {
      pipeline: "job",
      role: null,
      company: null,
      description: null,
      remote: null,
      hq: null,
      remotePolicy: null,
      employees: null,
      industry: null,
      comp: null,
      ...patch,
    },
    active,
  );
}

function bad(reason: string, createdAt: string): ExampleRow {
  return { verdict: "bad", reasons: [reason], source: "manual", createdAt, snapshot: {} };
}

function good(funding: string, employees: string): ExampleRow {
  return { verdict: "good", reasons: ["Got a real conversation"], source: "manual", createdAt: "2026-12-01", snapshot: { fundingRound: funding, employees } };
}

function badRow(funding: string, employees: string): ExampleRow {
  return { verdict: "bad", reasons: ["Company too early"], source: "manual", createdAt: "2026-12-01", snapshot: { fundingRound: funding, employees } };
}
