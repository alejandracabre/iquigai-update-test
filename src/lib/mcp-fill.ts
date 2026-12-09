export const DRAFT_KINDS = ["first touch", "follow-up", "cover letter"] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

export const ENRICH_INPUTS = ["website", "linkedin", "employees", "remote_policy", "hq", "funding", "what_they_do"] as const;

export const RECORD_ENRICH_FIELDS = ["website", "linkedin", "description", "employees", "hq", "funding", "remote_policy"] as const;

const FROM_RECORD = {
  website: "website",
  linkedin: "companyLinkedin",
  description: "description",
  employees: "employees",
  hq: "hq",
  funding: "fundingRound",
  remote_policy: "remotePolicy",
} as const;

export type EnrichRecordRow = Partial<Record<(typeof FROM_RECORD)[keyof typeof FROM_RECORD], string | null>>;

const COLUMNS = {
  website: "website",
  linkedin: "companyLinkedin",
  employees: "employees",
  remote_policy: "remotePolicy",
  hq: "hq",
  funding: "fundingRound",
  what_they_do: "description",
} as const;

export type EnrichColumn = (typeof COLUMNS)[keyof typeof COLUMNS];

export function missingEnrichFields(row: EnrichRecordRow): (typeof RECORD_ENRICH_FIELDS)[number][] {
  return RECORD_ENRICH_FIELDS.filter((name) => !clean(row[FROM_RECORD[name]]));
}

export function enrichmentView(row: EnrichRecordRow) {
  return {
    description: clean(row.description) || null,
    employees: clean(row.employees) || null,
    hq: clean(row.hq) || null,
    funding: clean(row.fundingRound) || null,
    remote_policy: clean(row.remotePolicy) || null,
    linkedin: clean(row.companyLinkedin) || null,
    missing: missingEnrichFields(row),
  };
}

export function enrichUpdates(
  current: Partial<Record<EnrichColumn, string | null>>,
  incoming: Partial<Record<(typeof ENRICH_INPUTS)[number] | "description", string | null>>,
  overwrite: boolean,
): { column: EnrichColumn; value: string }[] {
  const updates: { column: EnrichColumn; value: string }[] = [];
  for (const key of ENRICH_INPUTS) {
    const value = clean(incoming[key] ?? (key === "what_they_do" ? incoming.description : null));
    if (!value) continue;
    const column = COLUMNS[key];
    const existing = clean(current[column]);
    if (existing && !overwrite) continue;
    updates.push({ column, value });
  }
  return updates;
}

export function mergeDrafts(stored: string | null | undefined, kind: DraftKind, text: string): string {
  const parsed = readDrafts(stored);
  parsed[kind] = text.trim();
  return JSON.stringify(parsed);
}

export function readDrafts(stored: string | null | undefined): Partial<Record<DraftKind, string>> {
  if (!stored) return {};
  try {
    const parsed = JSON.parse(stored) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const drafts: Partial<Record<DraftKind, string>> = {};
    for (const kind of DRAFT_KINDS) {
      const value = (parsed as Record<string, unknown>)[kind];
      if (typeof value === "string" && value.trim()) drafts[kind] = value;
    }
    return drafts;
  } catch {
    return {};
  }
}

function clean(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}
