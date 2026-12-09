import assert from "node:assert/strict";
import test from "node:test";
import { dedupeAliases, fractionalJourney, ganttBars, jobExit, jobFunnel, jobJourney, jobKpis, fractionalKpis, journeyBalances, type MetricRecord } from "./metrics";
import { timelineMonths } from "./timeline";

const now = new Date("2026-12-01T17:00:00.000Z");

function record(patch: Partial<MetricRecord> & Pick<MetricRecord, "id" | "name">): MetricRecord {
  return {
    pipeline: "job",
    stage: "Applied",
    step: null,
    furthestStep: "Applied",
    closedReason: null,
    origin: "applied",
    company: patch.name,
    aliases: [],
    firstContactDate: "2026-11-20T17:00:00.000Z",
    lastTouchDate: "2026-11-20T17:00:00.000Z",
    createdAt: "2026-11-20T17:00:00.000Z",
    touches: [],
    rounds: [],
    outreach: [],
    ...patch,
  };
}

test("alias merge counts once", () => {
  const rows = [
    record({ id: "a", name: "Roadmap Inc", aliases: ["Roadmap", "RM"], pipeline: "fractional", stage: "In progress" }),
    record({ id: "b", name: "Roadmap", pipeline: "fractional" }),
  ];
  assert.equal(dedupeAliases(rows).length, 1);
  assert.equal(dedupeAliases(rows)[0]?.id, "a");
});

test("a fresh application is no answer yet, an old one is no response", () => {
  const fresh = record({ id: "fresh", name: "Fresh", firstContactDate: "2026-11-20T17:00:00.000Z" });
  const old = record({ id: "old", name: "Old", firstContactDate: "2026-10-01T17:00:00.000Z" });
  assert.equal(jobExit(fresh, now), "No answer yet");
  assert.equal(jobExit(old, now), "No response");
});

test("job kpis and funnel use furthest step", () => {
  const rows = [
    record({ id: "1", name: "Screen", furthestStep: "Screening", stage: "Discarded", closedReason: "Rejected" }),
    record({ id: "2", name: "Offer", furthestStep: "Offer received", stage: "Offer", step: "Declined" }),
    record({ id: "3", name: "Wait", furthestStep: "Applied", stage: "Applied" }),
    record({ id: "4", name: "Lead", furthestStep: null, stage: "Lead" }),
  ];
  const kpis = jobKpis(rows, "all", now);
  assert.equal(kpis.applications, 3);
  assert.equal(kpis.interviews, 2);
  assert.equal(kpis.offers, 1);
  const funnel = jobFunnel(rows, "all", now);
  assert.equal(funnel[0]?.count, 3);
  assert.equal(funnel.find((row) => row.label === "Screening")?.count, 2);
  assert.equal(funnel.find((row) => row.label === "Offer")?.count, 1);
  assert.equal(funnel[1]?.percent, 2 / 3);
});

test("journey rows keep every company in the trunk or an exit", () => {
  const rows = [
    record({ id: "ghost", name: "Ghost", furthestStep: "Applied", stage: "Discarded", closedReason: "Ghosted", firstContactDate: "2026-10-01T17:00:00.000Z" }),
    record({ id: "wait", name: "Wait", furthestStep: "Applied", stage: "Applied" }),
    record({ id: "screen", name: "Screen", furthestStep: "Screening", stage: "Discarded", closedReason: "Rejected" }),
    record({ id: "live", name: "Live", furthestStep: "Hiring manager", stage: "In progress" }),
    record({ id: "offer", name: "Globex", furthestStep: "Offer received", stage: "Offer", step: "Declined" }),
    record({ id: "out", name: "Withdrew", furthestStep: "Applied", stage: "Discarded", closedReason: "Withdrew", firstContactDate: "2026-10-01T17:00:00.000Z" }),
  ];
  const journey = jobJourney(rows, "all", now);
  assert.equal(journeyBalances(journey), true);
  const applied = journey.rows[0];
  assert.equal(applied?.count, 6);
  assert.equal(applied?.onward, 3);
  assert.equal(applied?.exits.reduce((sum, exit) => sum + exit.companies.length, 0), 3);
  const offer = journey.rows.find((row) => row.label === "Offer");
  assert.equal(offer?.count, 1);
  assert.equal(offer?.onward, 0);
  assert.equal(offer?.exits[0]?.label, "Declined");
  const kpis = jobKpis(rows, "all", now);
  assert.equal(kpis.replies, 3);
  const fractional = fractionalJourney(
    [
      record({ id: "lead", name: "Lead", pipeline: "fractional", stage: "Lead", furthestStep: null }),
      record({ id: "quiet", name: "Quiet", pipeline: "fractional", stage: "Contacted", furthestStep: null }),
      record({ id: "lost", name: "Lost", pipeline: "fractional", stage: "Lost", furthestStep: null }),
      record({ id: "talk", name: "Talk", pipeline: "fractional", stage: "In progress", step: "Intro call", furthestStep: null }),
    ],
    "all",
    now,
  );
  assert.equal(journeyBalances(fractional), true);
});

test("timeline ticks use month names", () => {
  const months = timelineMonths(new Date("2026-09-03T17:00:00.000Z"), new Date("2026-11-18T17:00:00.000Z"));
  assert.deepEqual(
    months.map((month) => month.label),
    ["Sep", "Oct", "Nov"],
  );
  assert.equal(months.some((month) => month.label === "6"), false);
});

test("gantt bars start at a real date and keep import-only records undated", () => {
  const imported = record({
    id: "lead",
    name: "Lead",
    pipeline: "fractional",
    stage: "Lead",
    furthestStep: null,
    firstContactDate: "2026-12-01T17:00:00.000Z",
    lastTouchDate: null,
    createdAt: "2026-12-01T17:00:00.000Z",
  });
  const emailed = record({
    id: "mail",
    name: "Mail",
    pipeline: "fractional",
    stage: "Contacted",
    furthestStep: null,
    firstContactDate: "2026-12-01T17:00:00.000Z",
    createdAt: "2026-12-01T17:00:00.000Z",
    outreach: ["2026-11-02T17:00:00.000Z"],
  });
  const rejected = record({
    id: "screen",
    name: "Screen",
    furthestStep: "Screening",
    stage: "Discarded",
    closedReason: "Rejected",
    firstContactDate: "2026-10-01T17:00:00.000Z",
    createdAt: "2026-12-01T17:00:00.000Z",
    rounds: [{ date: "2026-10-15T17:00:00.000Z", number: 1, type: "recruiter" }],
  });
  const bars = ganttBars([imported, emailed], "fractional", "all", now);
  assert.equal(bars.find((bar) => bar.id === "lead")?.undated, true);
  assert.equal(bars.find((bar) => bar.id === "mail")?.start.slice(0, 10), "2026-11-02");
  const job = ganttBars([rejected], "job", "all", now)[0];
  assert.equal(job?.status, "Rejected after screening");
  assert.equal(job?.cap, "rejected");
  assert.deepEqual(
    job?.segments.map((segment) => segment.tone),
    ["applied", "interview"],
  );
});

test("fractional reply rate is in progress over contacted", () => {
  const rows = [
    record({ id: "l", name: "Lead", pipeline: "fractional", stage: "Lead", furthestStep: null }),
    record({ id: "c", name: "Contacted", pipeline: "fractional", stage: "Contacted", furthestStep: null }),
    record({ id: "p", name: "Talking", pipeline: "fractional", stage: "In progress", step: "Intro call", furthestStep: null }),
  ];
  const kpis = fractionalKpis(rows, "all", now);
  assert.equal(kpis.leads, 1);
  assert.equal(kpis.contacted, 2);
  assert.equal(kpis.replyRate, 0.5);
  assert.equal(kpis.closed, 0);
});
