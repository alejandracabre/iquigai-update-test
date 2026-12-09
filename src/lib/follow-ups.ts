import { isInactiveRecord } from "@/lib/constants";
import { addTorontoDays, dayKey } from "@/lib/dates";

export const BASED_ON = ["last_in", "last_out", "stage_entered", "interview", "next_step"] as const;
export type BasedOn = (typeof BASED_ON)[number];

export const GUARDS = ["no_reply", "no_answer"] as const;
export type FollowGuard = (typeof GUARDS)[number];

export const BASED_ON_LABELS: Record<BasedOn, string> = {
  last_in: "Their last message",
  last_out: "My last message",
  stage_entered: "Entering this stage",
  interview: "The latest interview",
  next_step: "The date I set",
};

export const GUARD_LABELS: Record<FollowGuard | "always", string> = {
  always: "Always",
  no_reply: "No reply yet",
  no_answer: "I have not answered",
};

export type Direction = "in" | "out";

export function directionFor(channel: string, summary: string): Direction {
  const text = summary.toLowerCase();
  if (
    channel === "meeting" ||
    text.includes("interview") ||
    text.includes("reject") ||
    text.includes("they replied") ||
    /\breplied\b/.test(text)
  ) {
    return "in";
  }
  return "out";
}

export type FollowTouch = { id: string; date: Date; direction: Direction; log?: boolean };
export type FollowRound = { id: string; date: Date | null; status: string };
export type FollowContact = { id: string; sentAt: Date | null };

export type FollowRule = {
  id: string;
  pipeline: string;
  stage: string;
  step: string | null;
  basedOn: string;
  days: number;
  message: string;
  guard: string | null;
  active: boolean;
};

export type FollowDismissal = {
  recordId: string;
  ruleId: string;
  basisKey: string;
  doneAt: Date | null;
  snoozeUntil: Date | null;
};

export type FollowRecord = {
  id: string;
  pipeline: string;
  stage: string;
  step: string | null;
  name: string;
  company: string | null;
  firstContactDate: Date | null;
  stageEnteredAt: Date | null;
  nextStepDate: Date | null;
  createdAt: Date;
  touches: FollowTouch[];
  rounds: FollowRound[];
  contacts: FollowContact[];
};

export type DueBucket = "overdue" | "today" | "week";

export type DueItem = {
  recordId: string;
  ruleId: string;
  basisKey: string;
  pipeline: string;
  company: string;
  why: string;
  due: Date;
  bucket: DueBucket;
};

type Basis = { key: string; at: Date };
type Moment = { id: string; date: Date; direction: Direction };

function moments(record: FollowRecord): Moment[] {
  const touches = record.touches
    .filter((touch) => !touch.log)
    .map((touch) => ({ id: touch.id, date: touch.date, direction: touch.direction }));
  const sent = record.contacts
    .filter((contact): contact is FollowContact & { sentAt: Date } => contact.sentAt instanceof Date)
    .map((contact) => ({ id: `contact:${contact.id}`, date: contact.sentAt, direction: "out" as const }));
  return [...touches, ...sent].sort((left, right) => left.date.getTime() - right.date.getTime());
}

function latest(items: Moment[], direction: Direction): Moment | null {
  let found: Moment | null = null;
  for (const item of items) {
    if (item.direction === direction) found = item;
  }
  return found;
}

function bases(rule: FollowRule, record: FollowRecord, events: Moment[]): Basis[] {
  if (rule.basedOn === "last_in") {
    const last = latest(events, "in");
    return last ? [{ key: last.id, at: last.date }] : [];
  }
  if (rule.basedOn === "last_out") {
    const last = latest(events, "out");
    if (last) return [{ key: last.id, at: last.date }];
    if (record.stage === "Contacted") {
      const at = record.firstContactDate ?? record.stageEnteredAt;
      return at ? [{ key: `stage:${dayKey(at)}`, at }] : [];
    }
    return [];
  }
  if (rule.basedOn === "stage_entered") {
    const at = record.stageEnteredAt ?? record.firstContactDate ?? record.createdAt;
    return [{ key: `${record.stage}:${dayKey(at)}`, at }];
  }
  if (rule.basedOn === "interview") {
    const latest = record.rounds
      .filter((round): round is FollowRound & { date: Date } => round.date instanceof Date && round.status !== "cancelled")
      .sort((left, right) => right.date.getTime() - left.date.getTime() || right.id.localeCompare(left.id))[0];
    return latest ? [{ key: latest.id, at: latest.date }] : [];
  }
  if (rule.basedOn === "next_step" && record.nextStepDate) {
    return [{ key: dayKey(record.nextStepDate), at: record.nextStepDate }];
  }
  return [];
}

function blocked(guard: string | null, events: Moment[], at: Date): boolean {
  if (guard === "no_reply") return events.some((item) => item.direction === "in" && item.date > at);
  if (guard === "no_answer") return events.some((item) => item.direction === "out" && item.date > at);
  return false;
}

export function dueBucket(due: Date, now: Date): DueBucket | null {
  const dueDay = dayKey(due);
  const today = dayKey(now);
  if (dueDay < today) return "overdue";
  if (dueDay === today) return "today";
  if (dueDay <= dayKey(addTorontoDays(now, 7))) return "week";
  return null;
}

function matches(rule: FollowRule, record: FollowRecord): boolean {
  if (!rule.active || rule.pipeline !== record.pipeline || rule.stage !== record.stage) return false;
  return !rule.step || rule.step === record.step;
}

function dismissalKey(recordId: string, ruleId: string, basisKey: string): string {
  return `${recordId}\0${ruleId}\0${basisKey}`;
}

export function dueItems(records: FollowRecord[], rules: FollowRule[], dismissals: FollowDismissal[], now = new Date()): DueItem[] {
  const done = new Set<string>();
  const snooze = new Map<string, Date>();
  for (const item of dismissals) {
    const key = dismissalKey(item.recordId, item.ruleId, item.basisKey);
    if (item.doneAt) done.add(key);
    if (item.snoozeUntil) snooze.set(key, item.snoozeUntil);
  }

  const items: DueItem[] = [];
  for (const record of records) {
    if (isInactiveRecord(record.stage, record.step)) continue;
    const events = moments(record);
    const matched = rules.filter((rule) => matches(rule, record));
    const groups = new Map<string, FollowRule[]>();
    for (const rule of matched) {
      const key = `${rule.step ?? ""}\0${rule.basedOn}`;
      const list = groups.get(key) ?? [];
      list.push(rule);
      groups.set(key, list);
    }

    for (const chain of groups.values()) {
      const ordered = [...chain].sort((left, right) => left.days - right.days || left.id.localeCompare(right.id));
      const sample = ordered[0];
      if (!sample) continue;
      for (const basis of bases(sample, record, events)) {
        const pending = ordered.find((rule) => !done.has(dismissalKey(record.id, rule.id, basis.key)));
        if (!pending || blocked(pending.guard, events, basis.at)) continue;
        const heldUntil = snooze.get(dismissalKey(record.id, pending.id, basis.key));
        let due = addTorontoDays(basis.at, pending.days);
        if (heldUntil && dayKey(heldUntil) > dayKey(due)) due = heldUntil;
        const bucket = dueBucket(due, now);
        if (!bucket) continue;
        items.push({
          recordId: record.id,
          ruleId: pending.id,
          basisKey: basis.key,
          pipeline: record.pipeline,
          company: record.company?.trim() || record.name,
          why: pending.message,
          due,
          bucket,
        });
      }
    }
  }

  const order: Record<DueBucket, number> = { overdue: 0, today: 1, week: 2 };
  return items.sort(
    (left, right) => order[left.bucket] - order[right.bucket] || left.due.getTime() - right.due.getTime() || left.company.localeCompare(right.company),
  );
}

export function overdueIds(items: DueItem[]): string[] {
  return [...new Set(items.filter((item) => item.bucket === "overdue").map((item) => item.recordId))];
}
