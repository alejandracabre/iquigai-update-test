// Company grouping rules. The migration 20261208000000_companies runs the same
// rules in SQL, and company-groups.test.ts checks that both use the same host
// list. Keep them in step.

// Hosts shared by many companies. A website on one of these is not a company
// domain, so the card is grouped by name instead.
export const SHARED_HOSTS = [
  "linkedin.com",
  "github.com",
  "github.io",
  "notion.site",
  "notion.so",
  "medium.com",
  "substack.com",
  "wixsite.com",
  "webflow.io",
  "vercel.app",
  "netlify.app",
  "carrd.co",
  "linktr.ee",
  "greenhouse.io",
  "boards.greenhouse.io",
  "lever.co",
  "jobs.lever.co",
  "ashbyhq.com",
  "myworkdayjobs.com",
  "workable.com",
  "bamboohr.com",
  "smartrecruiters.com",
  "wellfound.com",
  "ycombinator.com",
] as const;

// Fields that live on the Company. Everything else stays on the card.
export const COMPANY_FIELDS = [
  "website",
  "companyLinkedin",
  "description",
  "hq",
  "employees",
  "pmCount",
  "remotePolicy",
  "fundingRound",
  "fundingAmount",
  "fundingDate",
  "investors",
  "careersUrl",
  "jobBoard",
  "jobBoardSlug",
  "jobBoardGuessed",
  "jobBoardUrl",
  "jobBoardPath",
  "openRoles",
  "openRolesUrl",
  "openPmRoles",
  "rolesCheckedAt",
  "researchSource",
  "companyFit",
] as const;
export type CompanyField = (typeof COMPANY_FIELDS)[number];

// A name-only match is blocked when these differ.
export const IDENTITY_FIELDS = ["hq", "fundingRound", "fundingAmount", "investors"] as const;

const COMPANY_FIELD_SET = new Set<string>(COMPANY_FIELDS);
export function isCompanyField(key: string): key is CompanyField {
  return COMPANY_FIELD_SET.has(key);
}

export function hostOf(website: string | null | undefined): string | null {
  const raw = (website ?? "").trim().toLowerCase();
  if (!raw) return null;
  const host = raw
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#:].*$/, "");
  return host || null;
}

export function isSharedHost(host: string): boolean {
  return SHARED_HOSTS.some((shared) => host === shared || host.endsWith(`.${shared}`));
}

// The company domain, or null for an empty site, a shared host, or text that
// is not a host.
export function domainKey(website: string | null | undefined): string | null {
  const host = hostOf(website);
  if (!host || !host.includes(".") || isSharedHost(host)) return null;
  return host;
}

export function companyNameKey(name: string | null | undefined): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/(?<![\p{L}\p{N}_])(inc|ltd|llc|corp|corporation|sas|gmbh|co|limited)(?![\p{L}\p{N}_])\.?/gu, "")
    .replace(/[^a-z0-9]/g, "");
}

export function parseAliases(value: string | string[] | null | undefined): string[] {
  if (Array.isArray(value)) return value.filter((item) => typeof item === "string" && item.trim());
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && item.trim() !== "") : [];
  } catch {
    return [];
  }
}

export type GroupCard = {
  id: string;
  name: string;
  company: string | null;
  website: string | null;
  aliases: string[];
  hq: string | null;
  fundingRound: string | null;
  fundingAmount: string | null;
  investors: string | null;
  updatedAt: Date;
};

export type CompanyGroup = { key: string; id: string; name: string; cardIds: string[] };

export type GroupReport = {
  sharedHostCards: { id: string; name: string; host: string }[];
  emptyNameCards: { id: string; name: string }[];
  sameNameDifferentDomains: { name: string; domains: string[] }[];
  blockedByConflict: { id: string; name: string; reason: string }[];
  ambiguousName: { id: string; name: string; domains: string[] }[];
};

function byId(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function companyName(card: GroupCard): string {
  return card.company?.trim() || card.name.trim();
}

function normalizedValue(value: string | null): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function conflictWith(card: GroupCard, members: GroupCard[]): string | null {
  for (const field of IDENTITY_FIELDS) {
    const mine = normalizedValue(card[field]);
    if (!mine) continue;
    const theirs = new Set(members.map((member) => normalizedValue(member[field])).filter(Boolean));
    if (theirs.size && !theirs.has(mine)) return field;
  }
  return null;
}

// Short stable id from the group key. The SQL uses the same formula:
// 'co_' || substr(md5(key), 1, 22).
export async function companyIdForKey(key: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  return `co_${createHash("md5").update(key).digest("hex").slice(0, 22)}`;
}

// Groups cards into companies:
// 1. Same domain (not a shared host) is one company, even when HQ or funding
//    differ. Those differences show up as field conflicts.
// 2. A card without a domain joins a domain company when its name or an alias
//    matches that company's names or aliases, exactly one company matches, and
//    HQ, funding and investors do not conflict.
// 3. Other cards group by normalized name. A name group whose cards conflict
//    on HQ, funding or investors is split: one company per card.
export async function groupCompanies(cards: GroupCard[]): Promise<{ groups: CompanyGroup[]; report: GroupReport }> {
  const report: GroupReport = { sharedHostCards: [], emptyNameCards: [], sameNameDifferentDomains: [], blockedByConflict: [], ambiguousName: [] };
  const keys = new Map<string, string>();
  const byDomain = new Map<string, GroupCard[]>();
  const rest: GroupCard[] = [];

  cards = [...cards].sort(byId);
  for (const card of cards) {
    if (!card.company?.trim()) report.emptyNameCards.push({ id: card.id, name: card.name });
    const host = hostOf(card.website);
    if (host && isSharedHost(host)) report.sharedHostCards.push({ id: card.id, name: companyName(card), host });
    const domain = domainKey(card.website);
    if (domain) byDomain.set(domain, [...(byDomain.get(domain) ?? []), card]);
    else rest.push(card);
  }

  const domainNames = new Map<string, Set<string>>();
  for (const [domain, members] of byDomain) {
    const names = new Set<string>();
    for (const member of members) {
      for (const name of [companyName(member), ...member.aliases]) {
        const key = companyNameKey(name);
        if (key) names.add(key);
      }
      keys.set(member.id, `d:${domain}`);
    }
    domainNames.set(domain, names);
  }

  const primaryNames = new Map<string, string[]>();
  for (const [domain, members] of byDomain) {
    const key = companyNameKey(companyName(members[0]));
    if (key) primaryNames.set(key, [...(primaryNames.get(key) ?? []), domain]);
  }
  for (const [, domains] of primaryNames) {
    if (domains.length > 1) report.sameNameDifferentDomains.push({ name: companyName(byDomain.get(domains[0])![0]), domains: [...domains].sort() });
  }

  const byName = new Map<string, GroupCard[]>();
  for (const card of rest) {
    const mine = [companyName(card), ...card.aliases].map(companyNameKey).filter(Boolean);
    const matches = [...domainNames].filter(([, names]) => mine.some((key) => names.has(key))).map(([domain]) => domain);
    if (matches.length === 1) {
      const reason = conflictWith(card, byDomain.get(matches[0])!);
      if (!reason) {
        keys.set(card.id, `d:${matches[0]}`);
        continue;
      }
      report.blockedByConflict.push({ id: card.id, name: companyName(card), reason: `${reason} differs from ${matches[0]}` });
    } else if (matches.length > 1) {
      report.ambiguousName.push({ id: card.id, name: companyName(card), domains: matches.sort() });
    }
    const key = companyNameKey(companyName(card)) || `id:${card.id}`;
    byName.set(key, [...(byName.get(key) ?? []), card]);
  }

  for (const [key, members] of byName) {
    const split = members.some((member, index) => conflictWith(member, members.slice(0, index)) !== null);
    for (const member of members) {
      if (split) {
        keys.set(member.id, `c:${member.id}`);
        report.blockedByConflict.push({ id: member.id, name: companyName(member), reason: "same name, different HQ, funding or investors" });
      } else keys.set(member.id, `n:${key}`);
    }
  }

  const grouped = new Map<string, GroupCard[]>();
  for (const card of cards) {
    const key = keys.get(card.id)!;
    grouped.set(key, [...(grouped.get(key) ?? []), card]);
  }
  const groups: CompanyGroup[] = [];
  for (const [key, members] of grouped) {
    const newest = [...members].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || byId(a, b));
    const named = newest.find((member) => member.company?.trim()) ?? newest[0];
    groups.push({ key, id: await companyIdForKey(key), name: companyName(named), cardIds: members.map((member) => member.id).sort() });
  }
  groups.sort((a, b) => a.key.localeCompare(b.key));
  return { groups, report };
}

// Picks one value per field: the most recently updated card with a value.
// Returns the fields where cards disagree.
export function pickCompanyValues<T extends { id: string; updatedAt: Date }>(
  members: T[],
  fields: readonly (keyof T & string)[],
): { values: Partial<T>; conflicts: { field: string; values: string[] }[] } {
  const newest = [...members].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || byId(a, b));
  const values: Partial<T> = {};
  const conflicts: { field: string; values: string[] }[] = [];
  for (const field of fields) {
    const present = newest.filter((member) => member[field] != null && String(member[field]).trim() !== "");
    if (present.length) values[field] = present[0][field];
    const distinct = [...new Set(present.map((member) => normalizedValue(String(member[field] instanceof Date ? (member[field] as Date).toISOString() : member[field]))))];
    if (distinct.length > 1) conflicts.push({ field, values: distinct });
  }
  return { values, conflicts };
}
