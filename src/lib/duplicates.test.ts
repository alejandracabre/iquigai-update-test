import assert from "node:assert/strict";
import test from "node:test";
import { closedLeadChoice, duplicateGroups, fieldConflicts, nameKey, pairKey, type DuplicateMember } from "./duplicates";

function member(patch: Partial<DuplicateMember>): DuplicateMember {
  return {
    id: "a",
    pipeline: "job",
    stage: "Lead",
    name: "Hooli",
    company: "Hooli",
    role: null,
    website: "https://hooli.example",
    companyLinkedin: null,
    aliases: [],
    furthestStep: null,
    updatedAt: "2026-12-01T00:00:00.000Z",
    roundCount: 0,
    ...patch,
  };
}

test("company suffixes and punctuation collapse to the same name", () => {
  assert.equal(nameKey("Synergy Labs"), nameKey("synergy"));
  assert.equal(nameKey("Blue Heron Software, Inc."), nameKey("blue-heron"));
  assert.equal(nameKey("Owner.io"), nameKey("Owner"));
  assert.equal(nameKey("Acme Ltd"), nameKey("Acme"));
  assert.equal(nameKey("Southwind.cloud"), "southwindcloud");
});

test("the same company is one group, including a discarded card", () => {
  const groups = duplicateGroups([
    member({ id: "old", name: "hooli", company: "hooli", stage: "Discarded", furthestStep: "Panel", website: null, roundCount: 2 }),
    member({ id: "new", name: "Hooli", company: "Hooli", stage: "Lead", website: "https://www.hooli.example" }),
    member({ id: "other", name: "Initech", company: "Initech", website: "https://initech.example" }),
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0]?.members.map((item) => item.id), ["old", "new"]);
  assert.equal(groups[0]?.reasons.includes("Same name"), true);
  assert.equal(groups[0]?.crossPipeline, false);
});

test("website, alias, and LinkedIn each match, and a shared job board does not", () => {
  const groups = duplicateGroups([
    member({ id: "vandelay", name: "vandelay", company: "vandelay", website: "https://vandelay.example", companyLinkedin: "https://www.linkedin.com/company/vandelay/" }),
    member({ id: "alias", name: "Other", company: "Other", website: null, aliases: ["Vandelay Inc"] }),
    member({ id: "board-a", name: "One", company: "One", website: "https://boards.greenhouse.io/one" }),
    member({ id: "board-b", name: "Two", company: "Two", website: "https://boards.greenhouse.io/two" }),
  ]);
  const ids = groups.map((group) => group.members.map((item) => item.id).sort());
  assert.deepEqual(ids, [["alias", "vandelay"]]);
});

test("the same company in two pipelines is not a duplicate", () => {
  const groups = duplicateGroups([
    member({ id: "job", pipeline: "job" }),
    member({ id: "fractional", pipeline: "fractional", stage: "Contacted" }),
  ]);
  assert.equal(groups.length, 0);
});

test("a shared company is a duplicate only with the same pipeline and role", () => {
  const ids = (records: DuplicateMember[]) => duplicateGroups(records).map((group) => group.members.map((item) => item.id).sort());
  // Different roles at one company: two real opportunities, not a duplicate.
  assert.deepEqual(ids([member({ id: "pm", role: "Senior PM" }), member({ id: "gpm", role: "Group PM" })]), []);
  // One has a role and one does not: not a duplicate.
  assert.deepEqual(ids([member({ id: "pm", role: "Senior PM" }), member({ id: "blank", role: null })]), []);
  // Same role, ignoring case and punctuation: a duplicate.
  assert.deepEqual(ids([member({ id: "a", role: "Senior PM" }), member({ id: "b", role: "senior pm." })]), [["a", "b"]]);
  // Both with no role: a duplicate.
  assert.deepEqual(ids([member({ id: "a", role: null }), member({ id: "b", role: "  " })]), [["a", "b"]]);
});

test("Applied stays ahead of Lead, and a reviewed pair is no longer a group", () => {
  const groups = duplicateGroups([
    member({ id: "lead", stage: "Lead", furthestStep: null }),
    member({ id: "applied", stage: "Applied", furthestStep: null }),
  ]);
  assert.deepEqual(groups[0]?.members.map((item) => item.id), ["applied", "lead"]);
  assert.equal(duplicateGroups([member({ id: "lead" }), member({ id: "applied", stage: "Applied" })], [pairKey("applied", "lead")]).length, 0);
});

test("a discarded card with a Lead that has open roles does not get a default", () => {
  assert.deepEqual(
    closedLeadChoice([
      { id: "closed", stage: "Discarded", openPmRoles: 0 },
      { id: "lead", stage: "Lead", openPmRoles: 4 },
    ]),
    { closedId: "closed", leadId: "lead" },
  );
  assert.equal(closedLeadChoice([{ id: "closed", stage: "Lost" }, { id: "lead", stage: "Lead", openPmRoles: 0 }]), null);
  assert.equal(closedLeadChoice([{ id: "applied", stage: "Applied" }, { id: "lead", stage: "Lead", openPmRoles: 2 }]), null);
});

test("a conflict defaults to the more recently updated value", () => {
  const conflicts = fieldConflicts(
    { website: "https://old.example", role: "Senior PM" },
    { website: "https://new.example", role: "Senior PM" },
    "2026-12-01T00:00:00.000Z",
    "2026-12-02T00:00:00.000Z",
  );
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0]?.field, "website");
  assert.equal(conflicts[0]?.use, "drop");
});
