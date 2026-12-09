export const MAIL_CATEGORIES = [
  "recruiter_outreach",
  "interview_invite",
  "rejection",
  "reply",
  "fractional_lead",
  "other",
] as const;

export type MailCategory = (typeof MAIL_CATEGORIES)[number];

export type GmailRecord = {
  id: string;
  pipeline: "job" | "fractional";
  stage: string;
  company: string | null;
  name: string;
  aliases: string[];
  website: string | null;
};

export type GmailContact = {
  email: string | null;
  recordId: string | null;
};

export type ClassifiedMail = {
  category: MailCategory;
  company: string | null;
  role: string | null;
  interviewDate: string | null;
  interviewer: string | null;
};

export type MailView = {
  id: string;
  fromEmail: string;
  fromName: string;
  subject: string;
  date: string;
  snippet: string;
  quote: string;
  body: string;
};

export type PlannedSuggestion = {
  kind: "new_lead" | "move_card" | "add_interview_round" | "log_touch";
  recordId: string | null;
  payload: Record<string, string>;
};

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

export function gmailSearchQuery(lastSync: Date | null): string {
  const window = lastSync ? `after:${Math.floor(lastSync.getTime() / 1000)}` : "newer_than:14d";
  return `${window} -in:chats -in:sent`;
}

export function plainVoice(text: string): string {
  return text
    .replace(/\u2014/g, ", ")
    .replace(/\u2013/g, ", ")
    .replace(/\s+--\s+/g, ", ")
    .replace(/\s+,/g, ",")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function parseClassification(text: string): ClassifiedMail {
  const empty: ClassifiedMail = {
    category: "other",
    company: null,
    role: null,
    interviewDate: null,
    interviewer: null,
  };
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return empty;
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    return empty;
  }
  if (!parsed || typeof parsed !== "object") return empty;
  const row = parsed as Record<string, unknown>;
  const category = MAIL_CATEGORIES.find((item) => item === row.category) ?? "other";
  const interviewDate = typeof row.interviewDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.interviewDate) ? row.interviewDate : null;
  return {
    category,
    company: clean(row.company),
    role: clean(row.role),
    interviewDate,
    interviewer: clean(row.interviewer),
  };
}

export function matchGmailRecord(
  input: { fromEmail: string; text: string },
  records: GmailRecord[],
  contacts: GmailContact[],
): GmailRecord | null {
  const email = input.fromEmail.trim().toLowerCase();
  const byContact = records.filter((record) =>
    contacts.some((contact) => contact.recordId === record.id && contact.email?.trim().toLowerCase() === email && email.includes("@")),
  );
  if (byContact.length === 1) return byContact[0];

  const domain = email.split("@")[1] ?? "";
  if (domain && !PUBLIC_DOMAINS.has(domain)) {
    const byDomain = records.filter((record) => websiteHost(record.website) === domain || contactDomain(record.id, domain, contacts));
    if (byDomain.length === 1) return byDomain[0];
  }

  const ranked = records
    .map((record) => ({ record, length: nameHit(input.text, record) }))
    .filter((item) => item.length > 0)
    .sort((left, right) => right.length - left.length);
  const best = ranked[0];
  const second = ranked[1];
  if (best && best.length !== second?.length) return best.record;
  return null;
}

export function planGmailSuggestion(thread: MailView, classified: ClassifiedMail, match: GmailRecord | null): PlannedSuggestion | null {
  const company = classified.company || match?.company || match?.name || thread.fromName || "Unknown company";
  const quote = thread.quote.slice(0, 280);
  if (classified.category === "other") return null;

  if (classified.category === "rejection") {
    if (!match) return null;
    if (match.pipeline === "job" && match.stage === "Discarded") return null;
    if (match.pipeline === "fractional" && match.stage === "Lost") return null;
    const stage = match.pipeline === "job" ? "Discarded" : "Lost";
    const closedReason = match.pipeline === "job" ? "Rejected" : "Not a fit";
    return {
      kind: "move_card",
      recordId: match.id,
      payload: { recordId: match.id, company, pipeline: match.pipeline, stage, closedReason, quote },
    };
  }

  if (classified.category === "interview_invite" && match) {
    const start = classified.interviewDate || thread.date.slice(0, 10);
    return {
      kind: "add_interview_round",
      recordId: match.id,
      payload: {
        recordId: match.id,
        company,
        start,
        interviewer: classified.interviewer ?? "",
        quote,
        threadId: thread.id,
      },
    };
  }

  if (classified.category === "reply") {
    if (!match) return null;
    return touch(match, company, thread, quote);
  }

  if (match && (classified.category === "recruiter_outreach" || classified.category === "fractional_lead")) {
    return touch(match, company, thread, quote);
  }

  const pipeline = classified.category === "fractional_lead" ? "fractional" : "job";
  return {
    kind: "new_lead",
    recordId: null,
    payload: {
      pipeline,
      stage: "Lead",
      company,
      name: company,
      role: classified.role ?? "",
      quote,
      fromName: thread.fromName,
    },
  };
}

function touch(match: GmailRecord, company: string, thread: MailView, quote: string): PlannedSuggestion {
  const summary = `Email: ${thread.subject || "Reply"}`.slice(0, 180);
  return {
    kind: "log_touch",
    recordId: match.id,
    payload: { recordId: match.id, company, summary, quote, direction: "in" },
  };
}

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text || null;
}

function nameHit(text: string, record: GmailRecord): number {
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

function websiteHost(website: string | null): string | null {
  if (!website) return null;
  try {
    const url = website.includes("://") ? new URL(website) : new URL(`https://${website}`);
    return url.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

function contactDomain(recordId: string, domain: string, contacts: GmailContact[]): boolean {
  return contacts.some((contact) => {
    if (contact.recordId !== recordId || !contact.email) return false;
    const host = contact.email.split("@")[1]?.toLowerCase() ?? "";
    return host === domain && !PUBLIC_DOMAINS.has(host);
  });
}
