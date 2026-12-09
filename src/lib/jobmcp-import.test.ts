import assert from "node:assert/strict";
import test from "node:test";
import { planJobmcp, previewCounts, previewLeads, type JobmcpRow } from "./jobmcp-import";

function row(patch: Partial<JobmcpRow>): JobmcpRow {
  return {
    company: "Stark Industries",
    website: "starkindustries.example",
    roleTitle: "Lead Product Manager",
    location: "Toronto",
    remote: "remote",
    jobPostUrl: "https://starkindustries.example/job-listing?gh_jid=1",
    postedDate: "2026-11-09",
    salary: "$134.7k-175k",
    whyFit: "Core platform",
    recommendation: "import",
    note: "",
    ...patch,
  };
}

test("import rows are ticked, maybe rows stay unticked, and skip rows are left out", () => {
  const plan = planJobmcp([
    row({ company: "Hooli", roleTitle: "Product Manager, Strategic Projects", recommendation: "import", jobPostUrl: "https://boards.example/strategic" }),
    row({ company: "Hooli", roleTitle: "Product Manager, Identity", recommendation: "maybe", jobPostUrl: "https://boards.example/identity", note: "Same Hooli card" }),
    row({ company: "Pied Piper", roleTitle: "Principal Product Manager, Ads Quality", recommendation: "skip" }),
    row({ company: "umbrella", roleTitle: "Senior Product Manager, Offers", recommendation: "import", jobPostUrl: "https://jobs.example/offers" }),
    row({ company: "Umbrella", roleTitle: "Growth Product Manager", recommendation: "maybe", jobPostUrl: "https://jobs.example/growth" }),
    row({}),
    row({ roleTitle: "Senior Product Manager, Data Interfaces", jobPostUrl: "https://starkindustries.example/job-listing?gh_jid=2", salary: "$145.5k-185k" }),
  ]);
  assert.deepEqual(plan.skipped, ["Pied Piper: Principal Product Manager, Ads Quality"]);
  const hooli = plan.cards.find((card) => card.company === "Hooli");
  const umbrella = plan.cards.find((card) => card.company === "Umbrella");
  const movable = plan.cards.find((card) => card.company === "Stark Industries");
  assert.equal(hooli?.roles.length, 2);
  assert.equal(hooli?.roles.filter((role) => role.picked).length, 1);
  assert.equal(hooli?.jobPostUrl, "https://boards.example/strategic");
  assert.equal(umbrella?.roles.length, 2);
  assert.equal(umbrella?.roles.filter((role) => role.picked).length, 1);
  assert.equal(movable?.roles.length, 2);
  assert.equal(movable?.roles.every((role) => role.picked), true);
  assert.equal(movable?.jobPostUrl, null);
  assert.equal(movable?.comp, null);
});

test("an existing card keeps the role, and a saved URL is a duplicate", () => {
  const preview = previewLeads(
    [
      row({ company: "Vandelay", website: "vandelay.example", roleTitle: "Senior Technical Product Manager", recommendation: "maybe", jobPostUrl: "https://vandelay.example/job/1" }),
      row({ company: "Vandelay", website: "vandelay.example", roleTitle: "Old role", recommendation: "import", jobPostUrl: "https://vandelay.example/job/old" }),
      row({ company: "Pied Piper", recommendation: "skip", jobPostUrl: "https://piedpiper.example/job" }),
    ],
    [
      {
        id: "vandelay",
        company: "vandelay",
        name: "vandelay",
        website: "https://vandelay.example",
        stage: "Discarded",
        closedReason: "Rejected after panel",
        aliases: [],
        urls: ["https://vandelay.example/job/old"],
      },
    ],
  );
  assert.equal(preview[0]?.status, "existing");
  assert.equal(preview[0]?.picked, false);
  assert.equal(preview[0]?.stageLabel, "vandelay · Discarded, Rejected after panel");
  assert.equal(preview[1]?.status, "duplicate");
  assert.equal(preview[2]?.status, "skip");
  assert.deepEqual(previewCounts(preview), { newCards: 0, added: 0, duplicates: 1, unticked: 1, skipped: 1 });
});
