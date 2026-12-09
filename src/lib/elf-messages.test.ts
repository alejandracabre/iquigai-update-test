import assert from "node:assert/strict";
import test from "node:test";
import { ELF_MESSAGES, pickElfLine } from "./elf-messages";
import { jobDescriptionText, matchIsStale, parseMatchScore } from "./match";

test("elf lines do not repeat back to back", () => {
  const lines = ELF_MESSAGES.roles;
  const first = pickElfLine(lines, null, 0);
  const second = pickElfLine(lines, first, 0);
  assert.notEqual(second, first);
  assert.equal(pickElfLine(["Only one"], "Only one", 0), "Only one");
});

test("a pasted job description wins over a fetched role", () => {
  const picked = jobDescriptionText({
    jobText: "Product manager role. Own the roadmap, talk to customers, and ship the billing workflow with the team.",
    jobPostUrl: "https://jobs.example/1",
    postings: [{ url: "https://jobs.example/1", rawText: "Fetched description that is long enough to score against a CV and a role." }],
  });
  assert.equal(picked?.key.startsWith("paste:"), true);
});

test("the score is stale when the CV or the description changes", () => {
  assert.equal(
    matchIsStale({ scored: true, matchCvAt: "2026-12-01T00:00:00.000Z", matchJdKey: "role:abc", cvUpdatedAt: "2026-12-02T00:00:00.000Z", jdKey: "role:abc" }),
    true,
  );
  assert.equal(
    matchIsStale({ scored: true, matchCvAt: "2026-12-01T00:00:00.000Z", matchJdKey: "role:abc", cvUpdatedAt: "2026-12-01T00:00:00.000Z", jdKey: "role:def" }),
    true,
  );
  assert.equal(
    matchIsStale({ scored: true, matchCvAt: "2026-12-01T00:00:00.000Z", matchJdKey: "role:abc", cvUpdatedAt: "2026-12-01T00:00:00.000Z", jdKey: "role:abc" }),
    false,
  );
});

test("a match score needs a number and three reasons", () => {
  const parsed = parseMatchScore('{"score":72,"reasons":["Roadmap overlap","Billing work","Customer calls"],"missing":["SQL"]}');
  assert.equal(parsed?.score, 72);
  assert.equal(parsed?.missing[0], "SQL");
  assert.equal(parseMatchScore('{"score":140,"reasons":["a","b","c"],"missing":[]}'), null);
  assert.equal(parseMatchScore('{"score":10,"reasons":["only one"],"missing":[]}'), null);
});
