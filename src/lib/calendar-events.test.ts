import assert from "node:assert/strict";
import test from "node:test";
import { calendarEvent } from "./calendar";
import { followUpEvent, interviewEvent, matchCalendarEvent, type CalendarRecord } from "./calendar-events";

const record: CalendarRecord = {
  id: "rec_1",
  name: "Acme",
  company: "Acme",
  aliases: [],
  website: "https://roadmap.example",
  roundDays: [],
};

test("an interview event names the company and step and links the card", () => {
  const body = interviewEvent({
    company: "Acme",
    step: "Hiring manager",
    role: "Senior PM",
    interviewer: "Ada",
    cardUrl: "http://localhost:3000/crm/?ids=rec_1",
    prepUrl: "https://docs.example/prep",
    start: new Date("2026-12-03T17:00:00.000Z"),
  });
  const packed = calendarEvent(body);
  assert.equal(packed.requestBody.summary, "Interview: Acme, Hiring manager");
  assert.match(String(packed.requestBody.description), /Role: Senior PM/);
  assert.match(String(packed.requestBody.description), /Interviewer: Ada/);
  assert.match(String(packed.requestBody.description), /Card: http:\/\/localhost:3000\/crm\/\?ids=rec_1/);
  assert.match(String(packed.requestBody.description), /Prep: https:\/\/docs.example\/prep/);
  assert.equal(packed.sendUpdates, "none");
  assert.equal("attendees" in packed.requestBody, false);
});

test("a follow-up is an all-day event on that Toronto day", () => {
  const body = followUpEvent({
    company: "Synergy Labs",
    message: "No reply in 10 days",
    day: "2026-12-04",
    cardUrl: "http://localhost:3000/crm/?ids=rec_2",
  });
  assert.equal(body.summary, "Synergy Labs: No reply in 10 days");
  assert.deepEqual(body.start, { date: "2026-12-04" });
  assert.deepEqual(body.end, { date: "2026-12-05" });
});

test("a calendar event can suggest an interview round", () => {
  const match = matchCalendarEvent(
    {
      id: "evt_1",
      summary: "Chat with Acme",
      description: "",
      start: "2026-12-10T15:00:00.000Z",
      emails: [],
    },
    [record],
    [],
    new Set(),
  );
  assert.deepEqual(match, { recordId: "rec_1", company: "Acme" });
});

test("a company email domain can match when the title does not", () => {
  const match = matchCalendarEvent(
    {
      id: "evt_2",
      summary: "Intro",
      description: "",
      start: "2026-12-11",
      emails: ["ada@roadmap.example"],
    },
    [{ ...record, name: "Acme", company: "Acme", website: "https://www.roadmap.example" }],
    [],
    new Set(),
  );
  assert.equal(match?.recordId, "rec_1");
});

test("a public inbox domain does not match a company", () => {
  const match = matchCalendarEvent(
    { id: "evt_3", summary: "Coffee", description: "", start: "2026-12-11", emails: ["ada@gmail.com"] },
    [record],
    [{ email: "ada@gmail.com", recordId: "rec_1" }],
    new Set(),
  );
  assert.equal(match, null);
});

test("events the CRM wrote are not suggested again", () => {
  const owned = matchCalendarEvent(
    { id: "evt_own", summary: "Interview: Acme, Screening", description: "Card: http://localhost:3000/crm/?ids=rec_1", start: "2026-12-12", emails: [] },
    [record],
    [],
    new Set(["evt_own"]),
  );
  const described = matchCalendarEvent(
    { id: "evt_copy", summary: "Interview: Acme, Screening", description: "Card: http://localhost:3000/crm/?ids=rec_1", start: "2026-12-12", emails: [] },
    [record],
    [],
    new Set(),
  );
  assert.equal(owned, null);
  assert.equal(described, null);
});

test("a day that already has a round is not suggested", () => {
  const match = matchCalendarEvent(
    { id: "evt_4", summary: "Acme screen", description: "", start: "2026-12-03T17:00:00.000Z", emails: [] },
    [{ ...record, roundDays: ["2026-12-03"] }],
    [],
    new Set(),
  );
  assert.equal(match, null);
});
