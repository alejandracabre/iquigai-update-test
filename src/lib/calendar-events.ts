import { TIMEZONE } from "@/lib/constants";
import { crmPublicUrl } from "@/lib/public-url";
import { dayKey } from "@/lib/dates";

const PUBLIC_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "aol.com",
]);

export function interviewEvent(input: {
  company: string;
  step: string;
  role: string | null;
  interviewer: string | null;
  cardUrl: string;
  prepUrl: string | null;
  start: Date;
}): Record<string, unknown> {
  const end = new Date(input.start.getTime() + 60 * 60 * 1000);
  const lines = [
    input.role ? `Role: ${input.role}` : null,
    input.interviewer ? `Interviewer: ${input.interviewer}` : null,
    `Card: ${input.cardUrl}`,
    input.prepUrl ? `Prep: ${input.prepUrl}` : "Prep notes are on the card.",
  ].filter((line): line is string => Boolean(line));
  return {
    summary: `Interview: ${input.company}, ${input.step}`,
    description: lines.join("\n"),
    start: { dateTime: input.start.toISOString(), timeZone: TIMEZONE },
    end: { dateTime: end.toISOString(), timeZone: TIMEZONE },
  };
}

export function followUpEvent(input: { company: string; message: string; day: string; cardUrl: string }): Record<string, unknown> {
  return {
    summary: `${input.company}: ${input.message}`,
    description: `Card: ${input.cardUrl}`,
    start: { date: input.day },
    end: { date: nextDayKey(input.day) },
  };
}

export function nextDayKey(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const shifted = new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1, (date ?? 1) + 1));
  return shifted.toISOString().slice(0, 10);
}

export type CalendarEventView = {
  id: string;
  summary: string;
  description: string;
  start: string | null;
  emails: string[];
};

export type CalendarRecord = {
  id: string;
  name: string;
  company: string | null;
  aliases: string[];
  website: string | null;
  roundDays: string[];
};

export type CalendarContact = {
  email: string | null;
  recordId: string | null;
};

export function matchCalendarEvent(
  event: CalendarEventView,
  records: CalendarRecord[],
  contacts: CalendarContact[],
  ownEventIds: Set<string>,
): { recordId: string; company: string } | null {
  if (!event.id || ownEventIds.has(event.id)) return null;
  const ownUrl = crmPublicUrl();
  if (ownUrl && event.description.includes(ownUrl)) return null;
  const text = `${event.summary}\n${event.description}`;
  const ranked = records
    .map((record) => ({ record, length: nameHit(text, record) }))
    .filter((item) => item.length > 0)
    .sort((left, right) => right.length - left.length);
  const best = ranked[0];
  const second = ranked[1];
  const named = best && best.length !== second?.length ? best.record : null;
  const record = named ?? domainMatch(event.emails, records, contacts);
  if (!record) return null;
  const day = eventDay(event.start);
  if (day && record.roundDays.includes(day)) return null;
  return { recordId: record.id, company: record.company || record.name };
}

function nameHit(text: string, record: CalendarRecord): number {
  const names = [record.company, record.name, ...record.aliases].filter((name): name is string => Boolean(name?.trim()));
  let best = 0;
  for (const name of names) {
    const needle = name.trim();
    if (needle.length < 3) continue;
    if (hasWord(text, needle)) best = Math.max(best, needle.length);
  }
  return best;
}

function hasWord(text: string, needle: string): boolean {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(text);
}

function domainMatch(emails: string[], records: CalendarRecord[], contacts: CalendarContact[]): CalendarRecord | null {
  const domains = emails
    .map((email) => email.split("@")[1]?.toLowerCase() ?? "")
    .filter((domain) => domain && !PUBLIC_DOMAINS.has(domain));
  if (!domains.length) return null;
  const hits = records.filter((record) => {
    const host = websiteHost(record.website);
    if (host && domains.includes(host)) return true;
    return contacts.some((contact) => {
      if (contact.recordId !== record.id || !contact.email) return false;
      const domain = contact.email.split("@")[1]?.toLowerCase() ?? "";
      return domains.includes(domain) && !PUBLIC_DOMAINS.has(domain);
    });
  });
  return hits.length === 1 ? hits[0] : null;
}

function eventDay(start: string | null): string | null {
  if (!start) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(start)) return start;
  const date = new Date(start);
  if (Number.isNaN(date.getTime())) return null;
  return dayKey(date);
}

function websiteHost(website: string | null): string | null {
  if (!website) return null;
  try {
    const url = website.includes("://") ? new URL(website) : new URL(`https://${website}`);
    return url.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}
