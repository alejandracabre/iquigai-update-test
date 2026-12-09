import { nameKey } from "@/lib/duplicates";

export const PERSON_STATUSES = ["Not contacted", "Invite sent", "Connected", "Replied", "No answer"] as const;
export type PersonStatus = (typeof PERSON_STATUSES)[number];

export const RELATIONSHIPS = ["recruiter", "hiring_manager", "referral", "client", "colleague", "other"] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];

export const RELATIONSHIP_LABELS: Record<Relationship, string> = {
  recruiter: "Recruiter",
  hiring_manager: "Hiring manager",
  referral: "Referral",
  client: "Client",
  colleague: "Colleague",
  other: "Other",
};

// Older words map to the current list: requested is Invite sent, and
// connected or accepted is Connected.
export function personStatus(value: string | null | undefined): PersonStatus | null {
  const key = value?.trim().toLowerCase() ?? "";
  if (!key) return null;
  if (key === "requested" || key === "invite sent") return "Invite sent";
  if (key === "connected" || key === "accepted") return "Connected";
  if (key === "replied") return "Replied";
  if (key === "no answer") return "No answer";
  if (key === "not contacted" || key === "none") return "Not contacted";
  return null;
}

export function relationshipOf(value: string | null | undefined): Relationship {
  const key = value?.trim().toLowerCase().replace(/[\s-]+/g, "_") ?? "";
  return (RELATIONSHIPS as readonly string[]).includes(key) ? (key as Relationship) : "other";
}

export function relationshipLabel(value: string | null | undefined): string {
  return RELATIONSHIP_LABELS[relationshipOf(value)];
}

export function splitPersonName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: "", lastName: "" };
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}

export function fullName(person: { firstName: string; lastName: string }): string {
  return `${person.firstName} ${person.lastName}`.trim() || "Unnamed";
}

export function linkedInProfileUrl(value: string): string {
  const trimmed = value.trim();
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withProtocol);
  } catch {
    throw new Error("That LinkedIn URL is not valid.");
  }
  const host = url.hostname.replace(/^www\./i, "").toLowerCase();
  if (host !== "linkedin.com" || !url.pathname.toLowerCase().includes("/in/")) throw new Error("Use a LinkedIn profile URL.");
  url.hash = "";
  url.search = "";
  if (url.pathname.endsWith("/")) url.pathname = url.pathname.slice(0, -1);
  return url.toString();
}

export type PersonRow = {
  id: string;
  firstName: string;
  lastName: string;
  title: string | null;
  company: string | null;
  email: string | null;
  linkedinUrl: string | null;
  relationship: string;
  status: string;
  nextStep: string | null;
  nextStepDate: Date | null;
  touches: { date: Date }[];
  links: { outreachAt: Date | null; record: { id: string; pipeline: string; company: string | null; name: string } }[];
};

// Last touch is the newest touch logged with the person, or the newest
// outreach on one of their cards.
export function personLastTouch(row: { touches: { date: Date }[]; links: { outreachAt: Date | null }[] }): Date | null {
  const dates = [...row.touches.map((touch) => touch.date), ...row.links.map((link) => link.outreachAt)].filter(
    (date): date is Date => date instanceof Date,
  );
  if (!dates.length) return null;
  return new Date(Math.max(...dates.map((date) => date.getTime())));
}

export type PeopleFilter = { query?: string; relationship?: string; pipeline?: string };

export function matchesPeopleFilter(row: PersonRow, filter: PeopleFilter): boolean {
  if (filter.relationship && filter.relationship !== "all" && relationshipOf(row.relationship) !== filter.relationship) return false;
  if (filter.pipeline && filter.pipeline !== "all" && !row.links.some((link) => link.record.pipeline === filter.pipeline)) return false;
  const query = filter.query?.trim().toLowerCase() ?? "";
  if (!query) return true;
  const haystack = [
    fullName(row),
    row.title,
    row.company,
    row.email,
    ...row.links.map((link) => link.record.company || link.record.name),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return query.split(/\s+/).every((word) => haystack.includes(word));
}

// A name found in a card field, such as "Hiring manager: Dana Wu". Returns the
// clean name, or null when the text does not look like a person's name.
export function personNameFromText(value: string | null | undefined): string | null {
  const text = value
    ?.replace(/\(.*?\)/g, " ")
    .split(/[,;|/]| - | at /i)[0]
    ?.replace(/^(mr|mrs|ms|dr)\.?\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || text.length < 3 || text.length > 60) return null;
  if (/@|https?:|\d/.test(text)) return null;
  const words = text.split(" ");
  if (words.length < 2 || words.length > 4) return null;
  if (!words.every((word) => /^[\p{Lu}][\p{L}'.-]*$/u.test(word))) return null;
  return text;
}

// A stable key for a suggested person on a card, so the same name is only
// suggested once per card.
export function suggestionKey(recordId: string, name: string): string {
  return `${recordId}:${nameKey(name) ?? name.toLowerCase()}`;
}
