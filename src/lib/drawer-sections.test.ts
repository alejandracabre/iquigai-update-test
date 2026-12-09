import assert from "node:assert/strict";
import test from "node:test";
import { COMPANY_SECTIONS, OPPORTUNITY_SECTIONS, countSummary, jobPostSummary, matchSummary, nextStepSummary, notesSummary, sectionOpen } from "./drawer-sections";

test("sections come in the agreed order", () => {
  assert.deepEqual(OPPORTUNITY_SECTIONS.map((item) => item.title), ["Next step", "Job description", "Match", "Interview rounds", "Touches", "Drafts", "Notes"]);
  assert.deepEqual(COMPANY_SECTIONS.map((item) => item.title), ["Basics", "Funding", "Hiring", "Other opportunities"]);
});

test("Next step, Job description, Match and Basics open by default, and a saved choice wins", () => {
  const open = [...OPPORTUNITY_SECTIONS, ...COMPANY_SECTIONS].filter((item) => sectionOpen({}, item.id)).map((item) => item.id);
  assert.deepEqual(open, ["next", "jd", "match", "basics"]);
  assert.equal(sectionOpen({ jd: false }, "jd"), false);
  assert.equal(sectionOpen({ notes: true }, "notes"), true);
});

test("each title has a short summary", () => {
  assert.equal(nextStepSummary("Follow up", "2026-12-08T17:00:00.000Z"), "Follow up · Dec 8");
  assert.equal(nextStepSummary("", null), "None");
  assert.equal(jobPostSummary("https://jobs.ashbyhq.com/wynd-labs/1234", false), "Ashby post");
  assert.equal(jobPostSummary("https://www.linkedin.com/jobs/view/123", false), "LinkedIn post");
  assert.equal(jobPostSummary("", true), "Saved");
  assert.equal(jobPostSummary("", false), "None yet");
  assert.equal(matchSummary(85), "85, strong");
  assert.equal(matchSummary(70), "70, good");
  assert.equal(matchSummary(55), "55, fair");
  assert.equal(matchSummary(30), "30, weak");
  assert.equal(matchSummary(null), "Not run");
  assert.equal(countSummary(0, null), "None yet");
  assert.equal(countSummary(5, "2026-12-08T17:00:00.000Z"), "5, last Dec 8");
  assert.equal(notesSummary("Met Dana at the meetup, she said the team is hiring"), "Met Dana at the meetup, she...");
  assert.equal(notesSummary("   "), "Empty");
});
