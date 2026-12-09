import { differenceInCalendarDays, format, startOfWeek, subWeeks } from "date-fns";
import { formatInTimeZone, toZonedTime } from "date-fns-tz";
import { TIMEZONE, isInactiveRecord } from "@/lib/constants";
import { countsInFunnel } from "@/lib/lead-quality";
import { dayKey } from "@/lib/dates";
import { stepRank } from "@/lib/steps";

export type RangeKey = "all" | "90" | "30";

export type MetricTouch = { date: string; channel: string; summary: string };
export type MetricRound = { date: string | null; number: number; type: string };

export type MetricRecord = {
  id: string;
  pipeline: string;
  stage: string;
  step: string | null;
  furthestStep: string | null;
  closedReason: string | null;
  origin: string | null;
  name: string;
  company: string | null;
  aliases: string[];
  firstContactDate: string | null;
  lastTouchDate: string | null;
  createdAt: string;
  touches: MetricTouch[];
  rounds: MetricRound[];
  outreach: string[];
  disqualifiedAt?: string | null;
};

export type FlowLink = { source: string; target: string; value: number; companies: string[] };
export type FlowModel = { nodes: { id: string; title: string }[]; links: FlowLink[] };
export type CountRow = { label: string; count: number; percent: number | null };
export type WeekRow = { label: string; count: number; replies: number };
export type SourceRow = { label: string; count: number; replyRate: number; interviewRate: number };
export type GanttTone = "applied" | "interview" | "offer";
export type GanttCap = "rejected" | "ghost" | "withdrew";
export type GanttDot = { date: string; label: string };
export type GanttSegment = { from: string; to: string; tone: GanttTone };
export type GanttBar = {
  id: string;
  name: string;
  status: string;
  start: string;
  end: string;
  open: boolean;
  undated: boolean;
  activity: string;
  segments: GanttSegment[];
  cap: GanttCap | null;
  dots: GanttDot[];
};

const APPLIED = stepRank("Applied");
const SCREENING = stepRank("Screening");
const OFFER = stepRank("Offer received");

const FUNNEL = ["Applied", "Screening", "Hiring manager", "Take home", "Technical", "Panel", "Final round", "Offer received"] as const;

function keyOf(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function displayName(record: Pick<MetricRecord, "company" | "name">): string {
  return record.company?.trim() || record.name;
}

export function dedupeAliases(records: MetricRecord[]): MetricRecord[] {
  const owner = new Map<string, string>();
  for (const record of records) {
    for (const alias of record.aliases) owner.set(keyOf(alias), record.id);
  }
  return records.filter((record) => {
    const named = owner.get(keyOf(record.name)) ?? owner.get(keyOf(record.company));
    return !named || named === record.id;
  });
}

function startDate(record: MetricRecord): string {
  return record.firstContactDate ?? record.createdAt;
}

export function inRange(record: MetricRecord, range: RangeKey, now: Date): boolean {
  if (range === "all") return true;
  const age = differenceInCalendarDays(now, new Date(startDate(record)));
  return age <= (range === "90" ? 90 : 30);
}

function ageDays(record: MetricRecord, now: Date): number {
  return differenceInCalendarDays(now, new Date(startDate(record)));
}

function replied(record: MetricRecord): boolean {
  if (stepRank(record.furthestStep) > APPLIED) return true;
  if (record.stage === "Offer" || record.stage === "In progress") return true;
  return record.closedReason === "Rejected" || record.closedReason === "Not eligible" || record.closedReason === "Role closed";
}

function interviewed(record: MetricRecord): boolean {
  return stepRank(record.furthestStep) >= SCREENING;
}

function offered(record: MetricRecord): boolean {
  return record.stage === "Offer" || stepRank(record.furthestStep) >= OFFER;
}

export function jobExit(record: MetricRecord, now: Date): string {
  if (offered(record)) return "Offer";
  if (record.stage === "In progress") return "Still in process";
  if (stepRank(record.furthestStep) <= APPLIED) {
    if (record.closedReason === "Rejected") return "Rejected before interview";
    if (record.closedReason === "Ghosted") return "Ghosted";
    if (record.closedReason === "Withdrew") return "Withdrew";
    if (record.closedReason === "Not eligible") return "Not eligible";
    if (record.closedReason === "Role closed") return "Role closed";
    if (ageDays(record, now) < 30 && record.stage === "Applied") return "No answer yet";
    return "No response";
  }
  if (record.closedReason === "Ghosted" || record.closedReason === "No response") return "Ghosted";
  const step = record.furthestStep ?? "Screening";
  return `Rejected after ${step}`;
}

function sourceLabel(record: MetricRecord): "Applications" | "Recruiter" | "Referral" {
  if (record.origin === "recruiter") return "Recruiter";
  if (record.origin === "referral") return "Referral";
  return "Applications";
}

export function jobApplications(records: MetricRecord[], range: RangeKey, now: Date): MetricRecord[] {
  return dedupeAliases(records).filter(
    (record) => record.pipeline === "job" && countsInFunnel(record) && stepRank(record.furthestStep) >= APPLIED && inRange(record, range, now),
  );
}

export function jobKpis(records: MetricRecord[], range: RangeKey, now: Date) {
  const apps = jobApplications(records, range, now);
  const replies = apps.filter(replied).length;
  const interviews = apps.filter(interviewed).length;
  const offers = apps.filter(offered).length;
  const base = apps.length || 1;
  return {
    applications: apps.length,
    responseRate: replies / base,
    interviewRate: interviews / base,
    offers,
    replies,
    interviews,
  };
}

const JOB_CHAIN = ["Applied", "Screening", "Hiring manager", "Take home", "Technical", "Panel", "Final round", "Offer received"] as const;

function stageTitle(stage: string): string {
  return stage === "Offer received" ? "Offer" : stage;
}

export type JourneyCompany = { id: string; name: string };
export type JourneyKind = "rejected" | "ghost" | "active" | "withdrew" | "other";
export type JourneyExit = { label: string; kind: JourneyKind; companies: JourneyCompany[] };
export type JourneyRow = { label: string; count: number; onward: number; companies: JourneyCompany[]; exits: JourneyExit[] };
export type JourneySource = { label: string; color: string; companies: JourneyCompany[] };
export type JourneyModel = { sources: JourneySource[]; rows: JourneyRow[] };

const SOURCE_COLORS: Record<string, string> = {
  Applications: "#2C5882",
  Recruiter: "#5A5048",
  Referral: "#B0552F",
};

function companyOf(record: MetricRecord): JourneyCompany {
  return { id: record.id, name: displayName(record) };
}

function groupExits(records: MetricRecord[], labelOf: (record: MetricRecord) => { label: string; kind: JourneyKind } | null): JourneyExit[] {
  const groups = new Map<string, JourneyExit>();
  for (const record of records) {
    const next = labelOf(record);
    if (!next) continue;
    const existing = groups.get(next.label);
    const company = companyOf(record);
    if (existing) existing.companies.push(company);
    else groups.set(next.label, { label: next.label, kind: next.kind, companies: [company] });
  }
  return [...groups.values()].filter((exit) => exit.companies.length >= 1);
}

function jobStop(record: MetricRecord, stage: string, now: Date): { label: string; kind: JourneyKind } {
  if (stage === "Offer received") {
    if (record.step === "Declined") return { label: "Declined", kind: "rejected" };
    if (record.step === "Accepted") return { label: "Accepted", kind: "active" };
    return { label: "Still in process", kind: "active" };
  }
  if (record.stage === "In progress") return { label: "Still in process", kind: "active" };
  if (record.closedReason === "Ghosted") return { label: "Ghosted", kind: "ghost" };
  if (record.closedReason === "No response") return { label: "No response", kind: "ghost" };
  if (record.closedReason === "Withdrew") return { label: "Withdrew", kind: "withdrew" };
  if (record.closedReason === "Role closed") return { label: "Role closed", kind: "ghost" };
  if (record.closedReason === "Not eligible") return { label: "Not eligible", kind: "other" };
  if (record.closedReason === "Rejected" && stage === "Applied") return { label: "Rejected before interview", kind: "rejected" };
  if (!record.closedReason || record.stage === "Applied") {
    if (ageDays(record, now) < 30) return { label: "No answer yet", kind: "ghost" };
    return { label: "No response", kind: "ghost" };
  }
  return { label: `Rejected after ${stage.toLowerCase()}`, kind: "rejected" };
}

export function journeyBalances(model: JourneyModel): boolean {
  return model.rows.every((row) => row.count === row.onward + row.exits.reduce((sum, exit) => sum + exit.companies.length, 0));
}

export function jobJourney(records: MetricRecord[], range: RangeKey, now: Date): JourneyModel {
  const apps = jobApplications(records, range, now);
  const sources: JourneySource[] = ["Applications", "Recruiter", "Referral"].flatMap((label) => {
    const companies = apps.filter((record) => sourceLabel(record) === label).map(companyOf);
    if (!companies.length) return [];
    return [{ label, color: SOURCE_COLORS[label] ?? "#2C5882", companies }];
  });
  const rows: JourneyRow[] = [];
  for (let index = 0; index < JOB_CHAIN.length; index += 1) {
    const stage = JOB_CHAIN[index] ?? "Applied";
    const next = JOB_CHAIN[index + 1];
    const here = apps.filter((record) => stepRank(record.furthestStep) >= stepRank(stage));
    if (!here.length) continue;
    const onward = next ? here.filter((record) => stepRank(record.furthestStep) >= stepRank(next)) : [];
    const stopped = here.filter((record) => !next || stepRank(record.furthestStep) < stepRank(next));
    rows.push({
      label: stageTitle(stage),
      count: here.length,
      onward: onward.length,
      companies: here.map(companyOf),
      exits: groupExits(stopped, (record) => jobStop(record, stage, now)),
    });
  }
  return { sources, rows };
}

const FRACTIONAL_ROWS = ["Lead", "Contacted", "In progress", "Closed"] as const;

function fractionalReached(record: MetricRecord, row: (typeof FRACTIONAL_ROWS)[number]): boolean {
  if (row === "Lead") return true;
  if (row === "Contacted") return record.stage !== "Lead";
  if (row === "In progress") return record.stage === "In progress" || record.stage === "Closed" || (record.stage === "Lost" && Boolean(record.step));
  return record.stage === "Closed";
}

export function fractionalJourney(records: MetricRecord[], range: RangeKey, now: Date): JourneyModel {
  const rows = fractionalRows(records, range, now);
  const journeyRows: JourneyRow[] = [];
  for (let index = 0; index < FRACTIONAL_ROWS.length; index += 1) {
    const label = FRACTIONAL_ROWS[index] ?? "Lead";
    const next = FRACTIONAL_ROWS[index + 1];
    const here = rows.filter((record) => fractionalReached(record, label));
    if (!here.length && label !== "Closed") continue;
    const onward = next ? here.filter((record) => fractionalReached(record, next)) : here;
    const stopped = next ? here.filter((record) => !fractionalReached(record, next)) : [];
    journeyRows.push({
      label,
      count: here.length,
      onward: onward.length,
      companies: here.map(companyOf),
      exits: groupExits(stopped, (record) => {
        if (record.stage === "Lost") return { label: "Lost", kind: "rejected" };
        if (record.stage === "In progress") return { label: "Still in process", kind: "active" };
        return { label: "No reply", kind: "ghost" };
      }),
    });
  }
  return { sources: [], rows: journeyRows };
}

export function jobFlow(records: MetricRecord[], range: RangeKey, now: Date): FlowModel {
  const apps = jobApplications(records, range, now);
  const nodes: { id: string; title: string }[] = [];
  const links: FlowLink[] = [];
  const seen = new Set<string>();
  const ensure = (id: string, title: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    nodes.push({ id, title });
  };
  const sources = new Map<string, MetricRecord[]>();
  for (const record of apps) {
    const source = sourceLabel(record);
    sources.set(source, [...(sources.get(source) ?? []), record]);
  }
  for (const [source, rows] of sources) {
    ensure(source, source);
    ensure("Applied", "Applied");
    links.push({ source, target: "Applied", value: rows.length, companies: rows.map(displayName) });
  }
  for (let index = 0; index < JOB_CHAIN.length; index += 1) {
    const stage = JOB_CHAIN[index] ?? "Applied";
    const next = JOB_CHAIN[index + 1];
    const here = apps.filter((record) => stepRank(record.furthestStep) >= stepRank(stage));
    if (!here.length) continue;
    ensure(stage, stageTitle(stage));
    if (!next) continue;
    const onward = here.filter((record) => stepRank(record.furthestStep) >= stepRank(next));
    if (!onward.length) continue;
    ensure(next, stageTitle(next));
    links.push({ source: stage, target: next, value: onward.length, companies: onward.map(displayName) });
  }
  return { nodes, links };
}

export function jobFunnel(records: MetricRecord[], range: RangeKey, now: Date): CountRow[] {
  const apps = jobApplications(records, range, now);
  const counts = FUNNEL.map((step) => apps.filter((record) => stepRank(record.furthestStep) >= stepRank(step === "Offer received" ? "Offer received" : step)).length);
  return FUNNEL.map((step, index) => ({
    label: step === "Offer received" ? "Offer" : step,
    count: counts[index] ?? 0,
    percent: index === 0 ? null : (counts[index - 1] ? (counts[index] ?? 0) / (counts[index - 1] ?? 1) : 0),
  }));
}

export function jobOutcomes(records: MetricRecord[], range: RangeKey, now: Date): CountRow[] {
  const apps = jobApplications(records, range, now).filter((record) => record.stage === "Discarded" || (record.stage === "Offer" && record.step === "Declined"));
  const labels = ["Rejected", "Ghosted", "No response", "Withdrew", "Role closed", "Not eligible", "Offer declined"];
  return labels.map((label) => ({
    label,
    count: apps.filter((record) => (label === "Offer declined" ? record.step === "Declined" : record.closedReason === label)).length,
    percent: null,
  }));
}

function weekKey(iso: string): string {
  const zoned = toZonedTime(new Date(iso), TIMEZONE);
  return format(startOfWeek(zoned, { weekStartsOn: 1 }), "yyyy-MM-dd");
}

function lastWeeks(now: Date, count: number): string[] {
  const zoned = toZonedTime(now, TIMEZONE);
  const start = startOfWeek(zoned, { weekStartsOn: 1 });
  return Array.from({ length: count }, (_, index) => format(subWeeks(start, count - 1 - index), "yyyy-MM-dd"));
}

function replyDate(record: MetricRecord): string | null {
  const rounds = record.rounds.map((round) => round.date).filter((date): date is string => Boolean(date)).sort();
  if (rounds[0]) return rounds[0];
  if (!replied(record)) return null;
  return record.lastTouchDate;
}

export function jobWeeks(records: MetricRecord[], range: RangeKey, now: Date): WeekRow[] {
  const apps = jobApplications(records, range, now);
  return lastWeeks(now, 16).map((start) => ({
    label: formatInTimeZone(new Date(`${start}T17:00:00.000Z`), TIMEZONE, "MMM d"),
    count: apps.filter((record) => weekKey(startDate(record)) === start).length,
    replies: apps.filter((record) => {
      const date = replyDate(record);
      return date ? weekKey(date) === start : false;
    }).length,
  }));
}

export function jobSources(records: MetricRecord[], range: RangeKey, now: Date): SourceRow[] {
  const apps = jobApplications(records, range, now);
  return (["Applications", "Recruiter", "Referral"] as const).map((label) => {
    const rows = apps.filter((record) => sourceLabel(record) === label);
    const base = rows.length || 1;
    return {
      label,
      count: rows.length,
      replyRate: rows.filter(replied).length / base,
      interviewRate: rows.filter(interviewed).length / base,
    };
  });
}

export function dayBuckets(records: MetricRecord[], repliedAt: (record: MetricRecord) => string | null): CountRow[] {
  const buckets = [
    { label: "0-3", test: (days: number) => days <= 3 },
    { label: "4-7", test: (days: number) => days >= 4 && days <= 7 },
    { label: "8-14", test: (days: number) => days >= 8 && days <= 14 },
    { label: "15-30", test: (days: number) => days >= 15 && days <= 30 },
    { label: "30+", test: (days: number) => days > 30 },
  ];
  const counts = buckets.map(() => 0);
  let none = 0;
  for (const record of records) {
    const date = repliedAt(record);
    if (!date) {
      none += 1;
      continue;
    }
    const days = Math.max(0, differenceInCalendarDays(new Date(date), new Date(startDate(record))));
    const index = buckets.findIndex((bucket) => bucket.test(days));
    if (index >= 0) counts[index] += 1;
  }
  return [
    ...buckets.map((bucket, index) => ({ label: bucket.label, count: counts[index] ?? 0, percent: null })),
    { label: "No reply", count: none, percent: null },
  ];
}

export function jobReplyDays(records: MetricRecord[], range: RangeKey, now: Date): CountRow[] {
  return dayBuckets(jobApplications(records, range, now), replyDate);
}

function fractionalRows(records: MetricRecord[], range: RangeKey, now: Date): MetricRecord[] {
  return dedupeAliases(records).filter((record) => record.pipeline === "fractional" && countsInFunnel(record) && inRange(record, range, now));
}

function reachedContacted(record: MetricRecord): boolean {
  return record.stage !== "Lead";
}

function reachedProgress(record: MetricRecord): boolean {
  return record.stage === "In progress" || record.stage === "Closed" || (record.stage === "Lost" && Boolean(record.step));
}

export function fractionalKpis(records: MetricRecord[], range: RangeKey, now: Date) {
  const rows = fractionalRows(records, range, now);
  const contacted = rows.filter(reachedContacted);
  const progress = rows.filter((record) => record.stage === "In progress").length;
  return {
    leads: rows.filter((record) => record.stage === "Lead").length,
    contacted: contacted.length,
    replyRate: contacted.length ? progress / contacted.length : 0,
    inProgress: progress,
    closed: rows.filter((record) => record.stage === "Closed").length,
  };
}

export function fractionalFlow(records: MetricRecord[], range: RangeKey, now: Date): FlowModel {
  const rows = fractionalRows(records, range, now);
  const steps = ["Intro call", "Proposal", "Fee negotiation", "Contact later"];
  const nodes = [
    { id: "start", title: "" },
    { id: "Lead", title: "Lead" },
    { id: "Contacted", title: "Contacted" },
    { id: "In progress", title: "In progress" },
    ...steps.map((step) => ({ id: step, title: step })),
    { id: "Closed", title: "Closed" },
    { id: "Lost", title: "Lost" },
  ];
  const links: FlowLink[] = [{ source: "start", target: "Lead", value: rows.length, companies: rows.map(displayName) }];
  const push = (source: string, target: string, group: MetricRecord[]) => {
    if (!group.length) return;
    links.push({ source, target, value: group.length, companies: group.map(displayName) });
  };
  push("Lead", "Contacted", rows.filter(reachedContacted));
  push("Contacted", "In progress", rows.filter(reachedProgress));
  push(
    "Contacted",
    "Lost",
    rows.filter((record) => record.stage === "Lost" && !record.step),
  );
  for (const step of steps) {
    const reached = rows.filter((record) => record.step === step);
    push("In progress", step, reached);
    push(
      step,
      "Closed",
      reached.filter((record) => record.stage === "Closed"),
    );
    push(
      step,
      "Lost",
      reached.filter((record) => record.stage === "Lost"),
    );
  }
  return { nodes: nodes.filter((node) => node.id === "start" || links.some((link) => link.source === node.id || link.target === node.id)), links };
}

export function fractionalFunnel(records: MetricRecord[], range: RangeKey, now: Date): CountRow[] {
  const rows = fractionalRows(records, range, now);
  const counts = [
    rows.length,
    rows.filter(reachedContacted).length,
    rows.filter(reachedProgress).length,
    rows.filter((record) => record.stage === "Closed").length,
  ];
  return ["Lead", "Contacted", "In progress", "Closed"].map((label, index) => ({
    label,
    count: counts[index] ?? 0,
    percent: index === 0 ? null : (counts[index - 1] ? (counts[index] ?? 0) / (counts[index - 1] ?? 1) : 0),
  }));
}

export function fractionalWeeks(records: MetricRecord[], range: RangeKey, now: Date): WeekRow[] {
  const rows = fractionalRows(records, range, now).filter(reachedContacted);
  return lastWeeks(now, 16).map((start) => ({
    label: formatInTimeZone(new Date(`${start}T17:00:00.000Z`), TIMEZONE, "MMM d"),
    count: rows.filter((record) => weekKey(startDate(record)) === start).length,
    replies: rows.filter((record) => reachedProgress(record) && record.lastTouchDate && weekKey(record.lastTouchDate) === start).length,
  }));
}

export function fractionalReplyDays(records: MetricRecord[], range: RangeKey, now: Date): CountRow[] {
  const rows = fractionalRows(records, range, now).filter(reachedContacted);
  return dayBuckets(rows, (record) => (reachedProgress(record) ? record.lastTouchDate : null));
}

export function lostReasons(records: MetricRecord[], range: RangeKey, now: Date): CountRow[] {
  const rows = fractionalRows(records, range, now).filter((record) => record.stage === "Lost");
  const labels = ["No response", "Not a fit", "Budget", "Went elsewhere", "Ghosted", "No reason"];
  return labels.map((label) => ({
    label,
    count: rows.filter((record) => (label === "No reason" ? !record.closedReason : record.closedReason === label)).length,
    percent: null,
  }));
}

function importDay(iso: string, createdAt: string): boolean {
  return dayKey(new Date(iso)) === dayKey(new Date(createdAt));
}

function historyDates(record: MetricRecord): string[] {
  const dates = [
    ...record.touches.map((touch) => touch.date),
    ...record.rounds.map((round) => round.date).filter((date): date is string => Boolean(date)),
    ...(record.outreach ?? []),
  ];
  if (record.firstContactDate && !importDay(record.firstContactDate, record.createdAt)) dates.push(record.firstContactDate);
  if (record.lastTouchDate && !importDay(record.lastTouchDate, record.createdAt)) dates.push(record.lastTouchDate);
  return dates.filter((date) => !importDay(date, record.createdAt)).sort();
}

function timelineStatus(record: MetricRecord, now: Date): string {
  const open = !isInactiveRecord(record.stage, record.step);
  if (record.pipeline === "fractional") {
    if (record.stage === "Lost") return record.closedReason ?? "Lost";
    if (record.stage === "Closed") return "Closed";
    return record.step ?? record.stage;
  }
  if (open && record.stage === "In progress") return record.step ?? record.furthestStep ?? "In progress";
  if (open && record.stage === "Offer") return record.step === "Declined" ? "Declined" : "Offer";
  if (open) return record.furthestStep === "Offer received" ? "Offer" : (record.furthestStep ?? record.stage);
  const exit = jobExit(record, now);
  if (exit.startsWith("Rejected after ")) return `Rejected after ${exit.slice("Rejected after ".length).toLowerCase()}`;
  return exit;
}

function bodyTone(record: MetricRecord): GanttTone {
  if (record.pipeline === "fractional") {
    if (record.stage === "Closed") return "offer";
    if (record.stage === "In progress") return "interview";
    return "applied";
  }
  if (offered(record)) return "offer";
  if (interviewed(record)) return "interview";
  return "applied";
}

function capFor(record: MetricRecord, open: boolean): GanttCap | null {
  if (open) return null;
  if (record.closedReason === "Ghosted" || record.closedReason === "No response") return "ghost";
  if (record.closedReason === "Withdrew") return "withdrew";
  return "rejected";
}

function segmentsFor(record: MetricRecord, start: string, end: string): GanttSegment[] {
  const rounds = record.rounds
    .map((round) => round.date)
    .filter((date): date is string => Boolean(date))
    .filter((date) => date > start && date < end)
    .sort();
  const points = [start, ...rounds, end].filter((point, index, all) => point !== all[index - 1]);
  if (points.length < 2) return [{ from: start, to: end, tone: bodyTone(record) }];
  return points.slice(0, -1).map((from, index) => {
    const to = points[index + 1] ?? end;
    const last = index === points.length - 2;
    let tone: GanttTone = index === 0 ? "applied" : "interview";
    if (last && offered(record)) tone = "offer";
    if (record.pipeline === "fractional" && record.stage === "In progress" && rounds.length === 0) tone = "interview";
    if (record.pipeline === "fractional" && record.stage === "Closed") tone = "offer";
    return { from, to, tone };
  });
}

function dotKind(channel: string): string {
  if (channel === "linkedin") return "LinkedIn";
  if (!channel) return "Touch";
  return channel.charAt(0).toUpperCase() + channel.slice(1);
}

export function ganttBars(records: MetricRecord[], track: "job" | "fractional", range: RangeKey, now: Date): GanttBar[] {
  const rows = track === "job" ? jobApplications(records, range, now) : fractionalRows(records, range, now);
  return rows.map((record) => {
    const open = !isInactiveRecord(record.stage, record.step);
    const dates = historyDates(record);
    const status = timelineStatus(record, now);
    if (!dates.length) {
      return {
        id: record.id,
        name: displayName(record),
        status,
        start: now.toISOString(),
        end: now.toISOString(),
        open,
        undated: true,
        activity: "",
        segments: [],
        cap: null,
        dots: [{ date: now.toISOString(), label: "No dated history" }],
      };
    }
    const start = dates[0] ?? now.toISOString();
    const latest = dates[dates.length - 1] ?? start;
    const end = open ? now.toISOString() : latest;
    const dots = [
      ...record.touches.map((touch) => ({ date: touch.date, label: dotKind(touch.channel) })),
      ...record.rounds.filter((round) => round.date).map((round) => ({ date: round.date as string, label: "Interview" })),
    ];
    return {
      id: record.id,
      name: displayName(record),
      status,
      start,
      end,
      open,
      undated: false,
      activity: latest,
      segments: segmentsFor(record, start, end),
      cap: capFor(record, open),
      dots,
    };
  });
}

export function jobTakeaway(records: MetricRecord[], range: RangeKey, now: Date): string {
  const sources = jobSources(records, range, now);
  const cold = sources.find((row) => row.label === "Applications");
  const recruiter = sources.find((row) => row.label === "Recruiter");
  if (cold && recruiter && cold.interviewRate > 0 && recruiter.count > 0) {
    const times = recruiter.interviewRate / cold.interviewRate;
    if (times >= 1.5) return `Recruiter-sourced roles reach an interview ${times.toFixed(times >= 10 ? 0 : 1)}x more often`;
  }
  const kpis = jobKpis(records, range, now);
  return `${kpis.interviews} of ${kpis.applications} applications reached an interview`;
}

export function percentLabel(value: number): string {
  return `${Math.round(value * 100)}%`;
}
