// Cards and their shared Company.
//
// Company fields (website, funding, hiring, research, aliases and the company
// name) live on Company. cardView() puts them back on the card in the old flat
// shape, so callers keep reading record.website or record.company. Writes go
// through splitCardPatch(): card fields go to the card, company fields go to
// the Company, which updates every card at that company.
import type { Company, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { IDENTITY_FIELDS, companyNameKey, domainKey, parseAliases } from "@/lib/company-groups";

type Client = Prisma.TransactionClient | typeof db;

export { cardView, mergeFieldMeta, splitCardPatch, withCompany, type CardCompany, type CompanyValues } from "@/lib/company-view";
import { cardView, splitCardPatch, withCompany, type CompanyValues, type Patch } from "@/lib/company-view";

// Updates a card and its company in one step. Company fields change for
// every card at that company.
// Job post links of every card at a company, newest card first. The hiring
// board comes from these before any guess.
export async function companyJobPostUrls(companyId: string, client: Client = db): Promise<string[]> {
  const rows = await client.record.findMany({ where: { companyId, jobPostUrl: { not: null } }, orderBy: { createdAt: "desc" }, select: { jobPostUrl: true } });
  return rows.map((row) => row.jobPostUrl ?? "").filter((url) => url.trim());
}

export async function updateCard(id: string, data: Patch, client: Client = db) {
  const { card, company } = splitCardPatch(data);
  const record = await client.record.update({ where: { id }, data: card as Prisma.RecordUncheckedUpdateInput, include: withCompany });
  if (!Object.keys(company).length) return cardView(record);
  const org = await client.company.update({
    where: { id: record.companyId },
    data: company as Prisma.CompanyUncheckedUpdateInput,
  });
  return cardView({ ...record, org });
}

export async function updateCompany(id: string, data: Patch, client: Client = db) {
  const { company } = splitCardPatch(data);
  if (!Object.keys(company).length) return client.company.findUniqueOrThrow({ where: { id } });
  return client.company.update({ where: { id }, data: company as Prisma.CompanyUncheckedUpdateInput });
}

function normalized(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function identityConflict(company: Partial<CompanyValues>, values: Patch): boolean {
  return IDENTITY_FIELDS.some((field) => {
    const mine = normalized(values[field]);
    const theirs = normalized(company[field]);
    return Boolean(mine && theirs && mine !== theirs);
  });
}

// Finds the company for a new card, or creates one. Same rules as the
// migration: same domain is the same company; without a domain, a name or
// alias match joins only when exactly one company matches and HQ, funding
// and investors do not conflict. Empty company fields are filled from the
// new card; filled ones are never overwritten.
export async function resolveCompanyId(input: { name: string; website?: string | null; aliases?: string[] | string | null; values?: Patch }, client: Client = db): Promise<string> {
  const name = input.name.trim() || "Unnamed company";
  const values = input.values ?? {};
  const domain = domainKey(input.website ?? (typeof values.website === "string" ? values.website : null));
  let match: Company | null = null;
  if (domain) match = await client.company.findFirst({ where: { domain }, orderBy: { createdAt: "asc" } });
  if (!match && !domain) {
    const keys = [name, ...parseAliases(input.aliases ?? null)].map(companyNameKey).filter(Boolean);
    if (keys.length) {
      const candidates = await client.company.findMany({ where: { nameKey: { in: keys } } });
      if (candidates.length === 1 && !identityConflict(candidates[0], values)) match = candidates[0];
    }
  }
  const { company } = splitCardPatch({ ...values, website: input.website ?? values.website });
  if (match) {
    const fill: Patch = {};
    for (const [key, value] of Object.entries(company)) {
      if (key === "name" || key === "nameKey" || key === "fieldMeta") continue;
      const current = (match as unknown as Patch)[key];
      if ((current == null || current === "" || current === false) && value != null && value !== "") fill[key] = value;
    }
    if (Object.keys(fill).length) await client.company.update({ where: { id: match.id }, data: fill as Prisma.CompanyUncheckedUpdateInput });
    return match.id;
  }
  const aliases = parseAliases(input.aliases ?? null);
  const created = await client.company.create({
    data: {
      ...(company as Prisma.CompanyUncheckedCreateInput),
      name,
      nameKey: companyNameKey(name),
      domain,
      aliases: JSON.stringify(aliases),
    },
  });
  return created.id;
}

// Creates a card, joining or creating its company.
export async function createCard(data: Patch, client: Client = db) {
  const { card } = splitCardPatch(data);
  const name = (typeof data.company === "string" && data.company.trim()) || String(data.name ?? "");
  const companyId = await resolveCompanyId(
    { name, website: typeof data.website === "string" ? data.website : null, aliases: (data.aliases as string | string[] | null) ?? null, values: data },
    client,
  );
  const record = await client.record.create({ data: { ...(card as Prisma.RecordUncheckedCreateInput), companyId }, include: withCompany });
  return cardView(record);
}

// Moves every card, contact and role alert from one company to another.
// The emptied company is deleted by the caller once its last card is gone.
// Returns what moved, so a caller with undo can record it.
export async function foldCompanyInto(
  client: Client,
  keepCompanyId: string,
  dropCompanyId: string,
): Promise<{ cards: string[]; people: string[]; movedAlerts: string[]; removedAlerts: Record<string, unknown>[] }> {
  const cards = await client.record.findMany({ where: { companyId: dropCompanyId }, select: { id: true } });
  await client.record.updateMany({ where: { companyId: dropCompanyId }, data: { companyId: keepCompanyId } });
  const people = await client.person.findMany({ where: { companyId: dropCompanyId }, select: { id: true } });
  await client.person.updateMany({ where: { companyId: dropCompanyId }, data: { companyId: keepCompanyId } });
  const kept = new Set((await client.roleAlert.findMany({ where: { companyId: keepCompanyId }, select: { url: true } })).map((alert) => alert.url));
  const movedAlerts: string[] = [];
  const removedAlerts: Record<string, unknown>[] = [];
  for (const alert of await client.roleAlert.findMany({ where: { companyId: dropCompanyId } })) {
    if (kept.has(alert.url)) {
      removedAlerts.push(JSON.parse(JSON.stringify(alert)) as Record<string, unknown>);
      await client.roleAlert.delete({ where: { id: alert.id } });
    } else {
      movedAlerts.push(alert.id);
      await client.roleAlert.update({ where: { id: alert.id }, data: { companyId: keepCompanyId } });
    }
  }
  return { cards: cards.map((card) => card.id), people: people.map((person) => person.id), movedAlerts, removedAlerts };
}

// Deletes companies that no longer have a card or a contact. A company picked
// for a contact on the contact page has no card yet and is kept.
export async function dropEmptyCompanies(ids: string[], client: Client = db): Promise<void> {
  if (!ids.length) return;
  await client.company.deleteMany({ where: { id: { in: ids }, records: { none: {} }, people: { none: {} } } });
}

// Number of cards per company, for "Shared by N cards".
export async function companyCardCounts(ids: string[], client: Client = db): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await client.record.groupBy({ by: ["companyId"], where: { companyId: { in: ids } }, _count: { _all: true } });
  return new Map(rows.map((row) => [row.companyId, row._count._all]));
}
