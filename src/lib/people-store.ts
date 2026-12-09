import { assertLocalWriteAllowed } from "@/lib/database-host";
import { cardView, resolveCompanyId } from "@/lib/company-store";
import { companyOnLink, companySuggestion, nameNeedsFixing, suggestedName, type CompanyRef } from "@/lib/contact-fixes";
import { roleOnLink } from "@/lib/contact-roles";
import { db } from "@/lib/db";
import { nameKey } from "@/lib/duplicates";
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
  type PeopleFilter,
  type PersonStatus,
  type Relationship,
} from "@/lib/people";

const LIST_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  title: true,
  company: true,
  email: true,
  linkedinUrl: true,
  relationship: true,
  status: true,
  nextStep: true,
  nextStepDate: true,
  org: { select: { name: true } },
  touches: { select: { date: true } },
  links: { select: { outreachAt: true, record: { select: { id: true, pipeline: true, org: { select: { name: true } }, name: true } } } },
} as const;

export type PersonListItem = {
  id: string;
  name: string;
  title: string | null;
  company: string | null;
  email: string | null;
  linkedinUrl: string | null;
  relationship: Relationship;
  status: string;
  lastTouch: string | null;
  nextStep: string | null;
  nextStepDate: string | null;
  pipelines: string[];
  cards: { id: string; name: string }[];
  needsName: boolean;
};

export async function listPeople(filter: PeopleFilter = {}): Promise<PersonListItem[]> {
  const rows = (await db.person.findMany({ select: LIST_SELECT, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] })).map((row) => ({
    ...row,
    links: row.links.map((link) => ({ ...link, record: { ...link.record, company: link.record.org.name } })),
  }));
  return rows
    .filter((row) => matchesPeopleFilter(row, filter))
    .map((row) => {
      const last = personLastTouch(row);
      return {
        id: row.id,
        name: fullName(row),
        title: row.title,
        company: row.org?.name || row.company || row.links[0]?.record.company || null,
        email: row.email,
        linkedinUrl: row.linkedinUrl,
        relationship: relationshipOf(row.relationship),
        status: personStatus(row.status) ?? "Not contacted",
        lastTouch: last?.toISOString() ?? null,
        nextStep: row.nextStep,
        nextStepDate: row.nextStepDate?.toISOString() ?? null,
        pipelines: [...new Set(row.links.map((link) => link.record.pipeline))],
        cards: row.links.map((link) => ({ id: link.record.id, name: link.record.company || link.record.name })),
        needsName: nameNeedsFixing(fullName(row)),
      };
    })
    .sort((a, b) => (b.lastTouch ?? "").localeCompare(a.lastTouch ?? "") || a.name.localeCompare(b.name));
}

export type PersonView = {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  title: string | null;
  company: string | null;
  email: string | null;
  linkedinUrl: string | null;
  relationship: Relationship;
  status: string;
  notes: string | null;
  nextStep: string | null;
  nextStepDate: string | null;
  source: string;
  lastTouch: string | null;
  // The linked Company, which the contact page shows and edits.
  companyId: string | null;
  companyName: string | null;
  companyCardIds: string[];
  // The one company of every linked card, offered when the contact has none.
  companySuggestion: CompanyRef | null;
  needsName: boolean;
  suggestedName: string | null;
  links: {
    id: string;
    role: string | null;
    outreachAt: string | null;
    outreachFormat: string | null;
    record: { id: string; name: string; company: string | null; pipeline: string; stage: string; step: string | null };
  }[];
  history: { id: string; date: string; kind: "touch" | "outreach"; summary: string; card: string }[];
};

export async function getPerson(id: string): Promise<PersonView | null> {
  const person = await db.person.findUnique({
    where: { id },
    include: {
      links: {
        orderBy: { createdAt: "asc" },
        include: { record: { select: { id: true, name: true, org: { select: { id: true, name: true } }, pipeline: true, stage: true, step: true } } },
      },
      org: { select: { id: true, name: true, records: { select: { id: true } } } },
      touches: { orderBy: { date: "desc" }, include: { record: { select: { org: { select: { name: true } }, name: true } } } },
    },
  });
  if (!person) return null;
  const last = personLastTouch(person);
  const cardOf = (record: { id: string; name: string; org: { id: string; name: string }; pipeline: string; stage: string; step: string | null }) => ({
    id: record.id,
    name: record.name,
    company: record.org.name,
    pipeline: record.pipeline,
    stage: record.stage,
    step: record.step,
  });
  const history = [
    ...person.touches.map((touch) => ({
      id: touch.id,
      date: touch.date.toISOString(),
      kind: "touch" as const,
      summary: touch.summary,
      card: touch.record.org.name || touch.record.name,
    })),
    ...person.links
      .filter((link) => link.outreachAt)
      .map((link) => ({
        id: `outreach:${link.id}`,
        date: link.outreachAt?.toISOString() ?? "",
        kind: "outreach" as const,
        summary: link.outreachFormat ? `Outreach by ${outreachLabel(link.outreachFormat)}` : "Outreach sent",
        card: link.record.org.name || link.record.name,
      })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return {
    id: person.id,
    firstName: person.firstName,
    lastName: person.lastName,
    name: fullName(person),
    title: person.title,
    company: person.company,
    email: person.email,
    linkedinUrl: person.linkedinUrl,
    relationship: relationshipOf(person.relationship),
    status: personStatus(person.status) ?? "Not contacted",
    notes: person.notes,
    nextStep: person.nextStep,
    nextStepDate: person.nextStepDate?.toISOString() ?? null,
    source: person.source,
    lastTouch: last?.toISOString() ?? null,
    companyId: person.org?.id ?? null,
    companyName: person.org?.name ?? null,
    companyCardIds: person.org?.records.map((record) => record.id) ?? [],
    companySuggestion: companySuggestion(person.companyId, person.links.map((link) => link.record.org)),
    needsName: nameNeedsFixing(fullName(person)),
    suggestedName: suggestedName(fullName(person), person.linkedinUrl),
    links: person.links.map((link) => ({
      id: link.id,
      role: link.role,
      outreachAt: link.outreachAt?.toISOString() ?? null,
      outreachFormat: link.outreachFormat,
      record: cardOf(link.record),
    })),
    history,
  };
}

function outreachLabel(format: string): string {
  if (format === "inmail") return "InMail";
  if (format === "linkedin_message") return "LinkedIn message";
  if (format === "connection_note") return "connection note";
  if (format === "email") return "email";
  return format;
}

export type PersonInput = {
  name: string;
  title?: string | null;
  company?: string | null;
  email?: string | null;
  linkedinUrl?: string | null;
  relationship?: string | null;
  status?: string | null;
  notes?: string | null;
  nextStep?: string | null;
  nextStepDate?: Date | null;
  source?: string;
};

function clean(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function personData(input: PersonInput) {
  const { firstName, lastName } = splitPersonName(input.name);
  if (!firstName) throw new Error("Add a name.");
  const email = clean(input.email)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("That email does not look right.");
  const linkedin = clean(input.linkedinUrl);
  return {
    firstName,
    lastName,
    title: clean(input.title),
    // The old company text is only changed when a value is passed.
    ...(input.company === undefined ? {} : { company: clean(input.company) }),
    email,
    linkedinUrl: linkedin ? linkedInProfileUrl(linkedin) : null,
    relationship: relationshipOf(input.relationship),
    status: personStatus(input.status) ?? "Not contacted",
    notes: clean(input.notes),
    nextStep: clean(input.nextStep),
    nextStepDate: input.nextStepDate ?? null,
  };
}

export async function createPerson(input: PersonInput): Promise<string> {
  assertLocalWriteAllowed();
  const data = personData(input);
  if (data.linkedinUrl) {
    const existing = await db.person.findUnique({ where: { linkedinUrl: data.linkedinUrl }, select: { id: true } });
    if (existing) return existing.id;
  }
  const created = await db.person.create({ data: { ...data, source: input.source ?? "manual" } });
  return created.id;
}

export async function updatePerson(id: string, input: PersonInput): Promise<void> {
  assertLocalWriteAllowed();
  const data = personData(input);
  if (data.linkedinUrl) {
    const other = await db.person.findUnique({ where: { linkedinUrl: data.linkedinUrl }, select: { id: true } });
    if (other && other.id !== id) throw new Error("Another person already has that LinkedIn URL.");
  }
  await db.person.update({ where: { id }, data });
}

export async function setPersonStatus(id: string, status: string): Promise<PersonStatus> {
  assertLocalWriteAllowed();
  const next = personStatus(status);
  if (!next) throw new Error("Choose Not contacted, Invite sent, Connected, Replied, or No answer.");
  await db.person.update({ where: { id }, data: { status: next } });
  return next;
}

// Sets the contact's company from the picker. The old company text follows
// the company name so search still finds the contact by company.
export async function setPersonCompany(id: string, companyId: string | null): Promise<CompanyRef | null> {
  assertLocalWriteAllowed();
  const company = companyId ? await db.company.findUnique({ where: { id: companyId }, select: { id: true, name: true } }) : null;
  if (companyId && !company) throw new Error("That company was not found.");
  await db.person.update({ where: { id }, data: { companyId: company?.id ?? null, company: company?.name ?? null } });
  return company;
}

// "New company" in the picker: reuses a company with the same name, or adds one.
export async function setPersonNewCompany(id: string, name: string): Promise<CompanyRef | null> {
  assertLocalWriteAllowed();
  const text = name.trim();
  if (!text) throw new Error("Add a company name.");
  const companyId = await resolveCompanyId({ name: text });
  return setPersonCompany(id, companyId);
}

export async function renamePerson(id: string, name: string): Promise<string> {
  assertLocalWriteAllowed();
  const { firstName, lastName } = splitPersonName(name);
  if (!firstName) throw new Error("Add a name.");
  await db.person.update({ where: { id }, data: { firstName, lastName } });
  return `${firstName} ${lastName}`.trim();
}

export async function companyOptions(): Promise<CompanyRef[]> {
  return db.company.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
}

// Links a person to a card. Linking twice keeps one link and updates the role.
export async function linkPerson(input: { personId: string; recordId: string; role?: string | null; outreachAt?: Date | null; outreachFormat?: string | null }) {
  assertLocalWriteAllowed();
  const [person, record] = await Promise.all([
    db.person.findUnique({ where: { id: input.personId }, select: { id: true, companyId: true, company: true, title: true } }),
    db.record.findUnique({ where: { id: input.recordId }, select: { id: true, companyId: true, org: { select: { name: true } } } }),
  ]);
  if (!person) throw new Error("That contact was not found.");
  if (!record) throw new Error("That card was not found.");
  // A contact with no company joins the company of the card they are linked to.
  // A contact who already has a company keeps it.
  const company = companyOnLink(person, { companyId: record.companyId, companyName: record.org.name });
  if (company) await db.person.update({ where: { id: person.id }, data: company });
  const existing = await db.personLink.findUnique({ where: { personId_recordId: { personId: input.personId, recordId: input.recordId } } });
  if (existing) {
    // A chosen role wins. With no role chosen, an empty role takes the
    // suggestion from the title, and a role already set is kept.
    const role = roleOnLink({ chosen: input.role, saved: existing.role, title: person.title });
    if (role && role !== existing.role) await db.personLink.update({ where: { id: existing.id }, data: { role } });
    return { linkId: existing.id, created: false };
  }
  const link = await db.personLink.create({
    data: {
      personId: input.personId,
      recordId: input.recordId,
      role: roleOnLink({ chosen: input.role, saved: null, title: person.title }),
      outreachAt: input.outreachAt ?? null,
      outreachFormat: input.outreachFormat ?? null,
    },
  });
  return { linkId: link.id, created: true };
}

export async function unlinkPerson(linkId: string): Promise<void> {
  assertLocalWriteAllowed();
  await db.personLink.deleteMany({ where: { id: linkId } });
}

export async function peopleOnCard(recordId: string) {
  const links = await db.personLink.findMany({
    where: { recordId },
    orderBy: { createdAt: "asc" },
    include: { person: { select: { id: true, firstName: true, lastName: true, title: true, linkedinUrl: true, email: true, relationship: true, status: true } } },
  });
  return links.map((link) => ({
    linkId: link.id,
    id: link.person.id,
    name: fullName(link.person),
    title: link.person.title,
    role: link.role,
    relationship: relationshipLabel(link.person.relationship),
    status: personStatus(link.person.status) ?? "Not contacted",
    linkedinUrl: link.person.linkedinUrl,
    email: link.person.email,
  }));
}

export async function personOptions(): Promise<{ id: string; name: string; company: string | null; title: string | null }[]> {
  const rows = await db.person.findMany({ select: { id: true, firstName: true, lastName: true, company: true, title: true }, orderBy: [{ firstName: "asc" }] });
  return rows.map((row) => ({ id: row.id, name: fullName(row), company: row.company, title: row.title }));
}

// Every person email with the cards it belongs to, for mail and calendar matching.
export async function personEmailsByCard(): Promise<{ email: string | null; recordId: string | null }[]> {
  const links = await db.personLink.findMany({ select: { recordId: true, person: { select: { email: true } } } });
  return links.map((link) => ({ email: link.person.email, recordId: link.recordId }));
}

export const PERSON_SUGGESTION = "add_person";
const SUGGESTION_SOURCE = "card_text";

export type PersonSuggestion = {
  id: string;
  name: string;
  relationship: Relationship;
  role: string;
  field: string;
  recordId: string;
  card: string;
  existingPersonId: string | null;
};

// Turns hiring manager and interviewer text on cards into People suggestions.
// A name already linked to that card is skipped, and each name is suggested
// once per card.
export async function suggestPeopleFromCards(): Promise<number> {
  assertLocalWriteAllowed();
  const [records, rounds, links] = await Promise.all([
    db.record.findMany({ where: { hiringManager: { not: null } }, select: { id: true, hiringManager: true } }),
    db.interviewRound.findMany({ where: { interviewer: { not: null } }, select: { recordId: true, interviewer: true, type: true } }),
    db.personLink.findMany({ select: { recordId: true, person: { select: { firstName: true, lastName: true } } } }),
  ]);
  const linked = new Set(links.map((link) => suggestionKey(link.recordId, fullName(link.person))));
  const found = new Map<string, { recordId: string; name: string; relationship: Relationship; role: string; field: string }>();
  for (const record of records) {
    const name = personNameFromText(record.hiringManager);
    if (name) found.set(suggestionKey(record.id, name), { recordId: record.id, name, relationship: "hiring_manager", role: "Hiring manager", field: "Hiring manager" });
  }
  for (const round of rounds) {
    const name = personNameFromText(round.interviewer);
    const key = name ? suggestionKey(round.recordId, name) : "";
    if (name && !found.has(key)) {
      const recruiter = round.type === "recruiter";
      found.set(key, {
        recordId: round.recordId,
        name,
        relationship: recruiter ? "recruiter" : round.type === "hiring_manager" ? "hiring_manager" : "other",
        role: recruiter ? "Recruiter" : "Interviewer",
        field: "Interviewer",
      });
    }
  }
  let added = 0;
  for (const [key, item] of found) {
    if (linked.has(key)) continue;
    const existing = await db.suggestion.findUnique({ where: { source_sourceThreadId_kind: { source: SUGGESTION_SOURCE, sourceThreadId: key, kind: PERSON_SUGGESTION } } });
    if (existing) continue;
    await db.suggestion.create({
      data: { kind: PERSON_SUGGESTION, source: SUGGESTION_SOURCE, sourceThreadId: key, recordId: item.recordId, payload: JSON.stringify(item) },
    });
    added += 1;
  }
  return added;
}

export async function listPersonSuggestions(): Promise<PersonSuggestion[]> {
  const rows = await db.suggestion.findMany({ where: { kind: PERSON_SUGGESTION, status: "pending" }, orderBy: { createdAt: "asc" } });
  const recordIds = rows.map((row) => row.recordId).filter((id): id is string => Boolean(id));
  const [records, people] = await Promise.all([
    db.record.findMany({ where: { id: { in: recordIds } }, select: { id: true, name: true , org: true } }).then((rows) => rows.map(cardView)),
    db.person.findMany({ select: { id: true, firstName: true, lastName: true } }),
  ]);
  const cards = new Map(records.map((record) => [record.id, record.company || record.name]));
  const byName = new Map(people.map((person) => [nameKey(fullName(person)), person.id]));
  return rows.flatMap((row) => {
    const payload = parsePayload(row.payload);
    if (!row.recordId || !payload.name || !cards.has(row.recordId)) return [];
    return [
      {
        id: row.id,
        name: payload.name,
        relationship: relationshipOf(payload.relationship),
        role: payload.role,
        field: payload.field,
        recordId: row.recordId,
        card: cards.get(row.recordId) ?? "",
        existingPersonId: byName.get(nameKey(payload.name)) ?? null,
      },
    ];
  });
}

// Accepting adds the person (or reuses one with the same name) and links them
// to the card.
export async function acceptPersonSuggestion(id: string, input: { name: string; relationship: string }): Promise<string> {
  assertLocalWriteAllowed();
  const row = await db.suggestion.findUnique({ where: { id } });
  if (!row || row.kind !== PERSON_SUGGESTION || row.status !== "pending" || !row.recordId) throw new Error("That suggestion is no longer waiting.");
  const payload = parsePayload(row.payload);
  const name = input.name.trim() || payload.name;
  const people = await db.person.findMany({ select: { id: true, firstName: true, lastName: true } });
  const match = people.find((person) => nameKey(fullName(person)) === nameKey(name));
  const personId = match?.id ?? (await createPerson({ name, relationship: input.relationship, source: "suggestion" }));
  await linkPerson({ personId, recordId: row.recordId, role: payload.role || null });
  await db.suggestion.update({ where: { id }, data: { status: "accepted" } });
  return personId;
}

export async function dismissPersonSuggestion(id: string): Promise<void> {
  assertLocalWriteAllowed();
  await db.suggestion.updateMany({ where: { id, kind: PERSON_SUGGESTION }, data: { status: "dismissed" } });
}

function parsePayload(raw: string): { name: string; relationship: string; role: string; field: string } {
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const text = (key: string) => (typeof value[key] === "string" ? (value[key] as string) : "");
    return { name: text("name"), relationship: text("relationship"), role: text("role"), field: text("field") };
  } catch {
    return { name: "", relationship: "", role: "", field: "" };
  }
}
