import assert from "node:assert/strict";
import test from "node:test";
import {
  fullName,
  linkedInProfileUrl,
  matchesPeopleFilter,
  personLastTouch,
  personNameFromText,
  personStatus,
  relationshipLabel,
  relationshipOf,
  splitPersonName,
  suggestionKey,
  type PersonRow,
} from "./people";

function row(extra: Partial<PersonRow> = {}): PersonRow {
  return {
    id: "p1",
    firstName: "Dana",
    lastName: "Wu",
    title: "Talent partner",
    company: "Examplecorp",
    email: "dana@examplecorp.test",
    linkedinUrl: null,
    relationship: "recruiter",
    status: "Connected",
    nextStep: null,
    nextStepDate: null,
    touches: [],
    links: [{ outreachAt: null, record: { id: "r1", pipeline: "job", company: "Examplecorp", name: "Examplecorp" } }],
    ...extra,
  };
}

test("old contact statuses map to the new list", () => {
  assert.equal(personStatus("requested"), "Invite sent");
  assert.equal(personStatus("Invite sent"), "Invite sent");
  assert.equal(personStatus("connected"), "Connected");
  assert.equal(personStatus("Accepted"), "Connected");
  assert.equal(personStatus("Replied"), "Replied");
  assert.equal(personStatus("no answer"), "No answer");
  assert.equal(personStatus("Not contacted"), "Not contacted");
  assert.equal(personStatus(""), null);
  assert.equal(personStatus("maybe"), null);
});

test("relationships fall back to other", () => {
  assert.equal(relationshipOf("Hiring manager"), "hiring_manager");
  assert.equal(relationshipOf("recruiter"), "recruiter");
  assert.equal(relationshipOf("friend"), "other");
  assert.equal(relationshipLabel("hiring_manager"), "Hiring manager");
});

test("names split and join", () => {
  assert.deepEqual(splitPersonName("  Dana  Lee Wu "), { firstName: "Dana", lastName: "Lee Wu" });
  assert.equal(fullName({ firstName: "", lastName: "" }), "Unnamed");
});

test("LinkedIn profile URLs are cleaned", () => {
  assert.equal(linkedInProfileUrl("linkedin.com/in/dana-wu/?trk=x"), "https://linkedin.com/in/dana-wu");
  assert.throws(() => linkedInProfileUrl("https://linkedin.com/company/examplecorp"), /profile/);
});

test("last touch is the newest touch or outreach", () => {
  const touch = new Date("2026-11-01T12:00:00Z");
  const outreach = new Date("2026-11-20T12:00:00Z");
  assert.equal(personLastTouch(row()), null);
  assert.equal(
    personLastTouch(row({ touches: [{ date: touch }], links: [{ outreachAt: outreach, record: { id: "r1", pipeline: "job", company: null, name: "X" } }] }))?.toISOString(),
    outreach.toISOString(),
  );
});

test("search and filters", () => {
  assert.equal(matchesPeopleFilter(row(), { query: "dana examplecorp" }), true);
  assert.equal(matchesPeopleFilter(row(), { query: "talent" }), true);
  assert.equal(matchesPeopleFilter(row(), { query: "zuluware" }), false);
  assert.equal(matchesPeopleFilter(row(), { relationship: "recruiter" }), true);
  assert.equal(matchesPeopleFilter(row(), { relationship: "client" }), false);
  assert.equal(matchesPeopleFilter(row(), { pipeline: "job" }), true);
  assert.equal(matchesPeopleFilter(row(), { pipeline: "fractional" }), false);
  assert.equal(matchesPeopleFilter(row(), { relationship: "all", pipeline: "all" }), true);
});

test("names are only suggested from text that looks like a name", () => {
  assert.equal(personNameFromText("Dana Wu"), "Dana Wu");
  assert.equal(personNameFromText("Dana Wu (VP Product)"), "Dana Wu");
  assert.equal(personNameFromText("Dana Wu, Head of Product"), "Dana Wu");
  assert.equal(personNameFromText("Dr. Sam Okafor"), "Sam Okafor");
  assert.equal(personNameFromText("Dana"), null);
  assert.equal(personNameFromText("the hiring manager"), null);
  assert.equal(personNameFromText("dana@examplecorp.test"), null);
  assert.equal(personNameFromText("Round 2 panel"), null);
  assert.equal(suggestionKey("r1", "Dana Wu"), suggestionKey("r1", "dana  wu"));
});
