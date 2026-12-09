import assert from "node:assert/strict";
import test from "node:test";
import {
  gmailSearchQuery,
  matchGmailRecord,
  parseClassification,
  planGmailSuggestion,
  plainVoice,
  type GmailRecord,
  type MailView,
} from "./gmail-plan";

const acme: GmailRecord = {
  id: "rec_acme",
  pipeline: "job",
  stage: "Applied",
  company: "Acme",
  name: "Acme",
  aliases: ["Acme Robotics"],
  website: "https://acme.example",
};

const north: GmailRecord = {
  id: "rec_north",
  pipeline: "fractional",
  stage: "Contacted",
  company: "Northwind",
  name: "Northwind",
  aliases: [],
  website: "northwind.example",
};

function mail(over: Partial<MailView> = {}): MailView {
  return {
    id: "thread_1",
    fromEmail: "ada@acme.example",
    fromName: "Ada Example",
    subject: "Next step",
    date: "2026-12-01T15:00:00.000Z",
    snippet: "Thanks for applying",
    quote: "Thanks for applying to Acme.",
    body: "Thanks for applying to Acme.",
    ...over,
  };
}

test("the first mail search is 14 days, then it continues after the last sync", () => {
  const last = new Date("2026-12-01T00:00:00.000Z");
  assert.equal(gmailSearchQuery(null), "newer_than:14d -in:chats -in:sent");
  assert.equal(gmailSearchQuery(last), `after:${Math.floor(last.getTime() / 1000)} -in:chats -in:sent`);
});

test("classification keeps a real category and drops a bad date", () => {
  const parsed = parseClassification('```json\n{"category":"interview_invite","company":"Acme","role":"PM","interviewDate":"tomorrow","interviewer":"Ada"}\n```');
  assert.equal(parsed.category, "interview_invite");
  assert.equal(parsed.company, "Acme");
  assert.equal(parsed.interviewDate, null);
  assert.equal(parsed.interviewer, "Ada");
  assert.equal(parseClassification("not json").category, "other");
});

test("a public inbox does not match a company by domain", () => {
  const match = matchGmailRecord({ fromEmail: "ada@gmail.com", text: "hello there" }, [acme], []);
  assert.equal(match, null);
});

test("a company domain matches one card", () => {
  const match = matchGmailRecord({ fromEmail: "ada@acme.example", text: "hello" }, [acme, north], []);
  assert.equal(match?.id, "rec_acme");
});

test("an exact contact email wins", () => {
  const match = matchGmailRecord(
    { fromEmail: "ada@gmail.com", text: "hello" },
    [acme, north],
    [{ email: "ada@gmail.com", recordId: "rec_north" }],
  );
  assert.equal(match?.id, "rec_north");
});

test("other mail is ignored", () => {
  const planned = planGmailSuggestion(mail(), { category: "other", company: null, role: null, interviewDate: null, interviewer: null }, null);
  assert.equal(planned, null);
});

test("a recruiter with no card becomes a job lead", () => {
  const planned = planGmailSuggestion(mail({ fromEmail: "recruiter@agency.example", fromName: "Sam" }), {
    category: "recruiter_outreach",
    company: "Initech",
    role: "Senior PM",
    interviewDate: null,
    interviewer: null,
  }, null);
  assert.equal(planned?.kind, "new_lead");
  assert.equal(planned?.payload.pipeline, "job");
  assert.equal(planned?.payload.company, "Initech");
  assert.equal(planned?.payload.role, "Senior PM");
});

test("a fractional note with no card becomes a fractional lead", () => {
  const planned = planGmailSuggestion(mail(), {
    category: "fractional_lead",
    company: "Harbor",
    role: null,
    interviewDate: null,
    interviewer: null,
  }, null);
  assert.equal(planned?.kind, "new_lead");
  assert.equal(planned?.payload.pipeline, "fractional");
});

test("a reply on an existing card logs an inbound touch", () => {
  const planned = planGmailSuggestion(mail(), {
    category: "reply",
    company: "Acme",
    role: null,
    interviewDate: null,
    interviewer: null,
  }, acme);
  assert.equal(planned?.kind, "log_touch");
  assert.equal(planned?.recordId, "rec_acme");
  assert.equal(planned?.payload.direction, "in");
});

test("a reply with no card is ignored", () => {
  const planned = planGmailSuggestion(mail(), {
    category: "reply",
    company: null,
    role: null,
    interviewDate: null,
    interviewer: null,
  }, null);
  assert.equal(planned, null);
});

test("a rejection moves a job card to Discarded and a fractional card to Lost", () => {
  const job = planGmailSuggestion(mail(), {
    category: "rejection",
    company: "Acme",
    role: null,
    interviewDate: null,
    interviewer: null,
  }, acme);
  assert.equal(job?.kind, "move_card");
  assert.equal(job?.payload.stage, "Discarded");
  assert.equal(job?.payload.closedReason, "Rejected");

  const client = planGmailSuggestion(mail(), {
    category: "rejection",
    company: "Northwind",
    role: null,
    interviewDate: null,
    interviewer: null,
  }, north);
  assert.equal(client?.payload.stage, "Lost");
  assert.equal(client?.payload.closedReason, "Not a fit");
});

test("a rejection of a card that is already closed is ignored", () => {
  const planned = planGmailSuggestion(mail(), {
    category: "rejection",
    company: "Acme",
    role: null,
    interviewDate: null,
    interviewer: null,
  }, { ...acme, stage: "Discarded" });
  assert.equal(planned, null);
});

test("an interview invite on a card adds a round", () => {
  const planned = planGmailSuggestion(mail(), {
    category: "interview_invite",
    company: "Acme",
    role: "Senior PM",
    interviewDate: "2026-12-03",
    interviewer: "Ada",
  }, acme);
  assert.equal(planned?.kind, "add_interview_round");
  assert.equal(planned?.payload.start, "2026-12-03");
  assert.equal(planned?.payload.interviewer, "Ada");
  assert.equal(planned?.payload.threadId, "thread_1");
});

test("draft text loses em dashes", () => {
  assert.equal(plainVoice("Hello — there – friend -- again"), "Hello, there, friend, again");
});
