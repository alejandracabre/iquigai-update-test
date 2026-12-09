export const ENRICH_FIELDS = [
  ["website", "Website"],
  ["companyLinkedin", "LinkedIn"],
  ["description", "What they do"],
  ["hq", "HQ"],
  ["employees", "Employees"],
  ["fundingRound", "Funding round"],
  ["fundingAmount", "Funding amount"],
  ["fundingDate", "Funding date"],
  ["investors", "Lead investors"],
  ["remotePolicy", "Remote policy"],
  ["openRoles", "Open PM roles"],
  ["openRolesUrl", "Open PM roles link"],
] as const;

export type EnrichField = (typeof ENRICH_FIELDS)[number][0];
export const ENRICH_BATCH = 1;
export const STALE_DAYS = 90;

const LABELS = Object.fromEntries(ENRICH_FIELDS) as Record<EnrichField, string>;

export type FieldMetaEntry = { source: string; at: string };
export type FieldMeta = Partial<Record<EnrichField, FieldMetaEntry>>;

export type EnrichValues = Record<EnrichField, string>;

export type EnrichSnapshot = {
  values: EnrichValues;
  meta: FieldMeta;
};

export type WebsiteOwner = { id: string; company: string; website: string | null };

export type EnrichRow = {
  field: EnrichField;
  label: string;
  current: string;
  suggested: string;
  source: string;
  overwrite: boolean;
  duplicate: { id: string; company: string } | null;
};

export function isEnrichField(value: string): value is EnrichField {
  return ENRICH_FIELDS.some(([field]) => field === value);
}

export function emptyValues(): EnrichValues {
  return {
    website: "",
    companyLinkedin: "",
    description: "",
    hq: "",
    employees: "",
    fundingRound: "",
    fundingAmount: "",
    fundingDate: "",
    investors: "",
    remotePolicy: "",
    openRoles: "",
    openRolesUrl: "",
  };
}

export function oneLine(value: unknown, max = 240): string {
  if (typeof value !== "string") return "";
  return value.replace(/[—–]/g, ", ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function sourceUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function websiteHost(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text) return null;
  try {
    const url = new URL(text.includes("://") ? text : `https://${text}`);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    return host.includes(".") ? host : null;
  } catch {
    return null;
  }
}

export function parseFieldMeta(value: string | null | undefined): FieldMeta {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const meta: FieldMeta = {};
    for (const [field] of ENRICH_FIELDS) {
      const entry = (parsed as Record<string, unknown>)[field];
      if (!entry || typeof entry !== "object") continue;
      const source = sourceUrl(String((entry as { source?: unknown }).source ?? ""));
      const at = String((entry as { at?: unknown }).at ?? "");
      if (!source || !Number.isFinite(new Date(at).getTime())) continue;
      meta[field] = { source, at };
    }
    return meta;
  } catch {
    return {};
  }
}

export function fieldAgeDays(at: string, now = new Date()): number {
  const then = new Date(at).getTime();
  if (!Number.isFinite(then)) return 0;
  return Math.floor((now.getTime() - then) / 86_400_000);
}

export function isStale(at: string, now = new Date()): boolean {
  return fieldAgeDays(at, now) >= STALE_DAYS;
}

export function updatedLabel(at: string, now = new Date()): string {
  const days = Math.max(0, fieldAgeDays(at, now));
  if (days < 1) return "Updated today";
  if (days < 30) return days === 1 ? "Updated 1 day ago" : `Updated ${days} days ago`;
  const months = Math.max(1, Math.round(days / 30));
  return months === 1 ? "Updated 1 month ago" : `Updated ${months} months ago`;
}

export function fieldNote(entry: FieldMetaEntry | undefined, now = new Date()): string | null {
  if (!entry?.at) return null;
  const label = updatedLabel(entry.at, now);
  return isStale(entry.at, now) ? `${label}. A refresh is ready.` : label;
}

export function fieldNeedsWork(value: string, at: string | undefined, now = new Date()): boolean {
  if (!value.trim()) return true;
  if (!at) return false;
  return isStale(at, now);
}

export function cardNeedsEnrich(snapshot: EnrichSnapshot, now = new Date()): boolean {
  return ENRICH_FIELDS.some(([field]) => fieldNeedsWork(snapshot.values[field], snapshot.meta[field]?.at, now));
}

export function valuesFromCard(card: {
  website: string | null;
  companyLinkedin: string | null;
  description: string | null;
  hq: string | null;
  employees: string | null;
  fundingRound: string | null;
  fundingAmount: string | null;
  fundingDate: string | null;
  investors: string | null;
  remotePolicy?: string | null;
  openRoles?: string | null;
  openRolesUrl?: string | null;
  fieldMeta?: FieldMeta | string | null;
}): EnrichSnapshot {
  const values = emptyValues();
  for (const [field] of ENRICH_FIELDS) {
    if (field === "fundingDate") {
      values.fundingDate = card.fundingDate ? card.fundingDate.slice(0, 10) : "";
      continue;
    }
    const raw = card[field];
    values[field] = typeof raw === "string" ? raw : "";
  }
  const meta = typeof card.fieldMeta === "string" || card.fieldMeta == null ? parseFieldMeta(card.fieldMeta) : card.fieldMeta;
  return { values, meta };
}

export function metaAfterEdits(meta: FieldMeta, changes: { field: EnrichField; changed: boolean }[]): FieldMeta {
  const next = { ...meta };
  for (const change of changes) {
    if (change.changed) delete next[change.field];
  }
  return next;
}

export function parseEnrichment(text: string): { values: Partial<EnrichValues>; sources: Partial<Record<EnrichField, string>> } {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return { values: {}, sources: {} };
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    const values: Partial<EnrichValues> = {};
    for (const [field] of ENRICH_FIELDS) {
      const cleaned = oneLine(parsed[field], field === "description" ? 180 : 240);
      if (!cleaned) continue;
      if (field === "fundingDate" && !/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) continue;
      values[field] = cleaned;
    }
    const sources: Partial<Record<EnrichField, string>> = {};
    const rawSources = parsed.sources;
    if (rawSources && typeof rawSources === "object" && !Array.isArray(rawSources)) {
      for (const [field] of ENRICH_FIELDS) {
        const url = sourceUrl(oneLine((rawSources as Record<string, unknown>)[field]));
        if (url) sources[field] = url;
      }
    }
    return { values, sources };
  } catch {
    return { values: {}, sources: {} };
  }
}

export function planSuggestions(input: {
  selfId: string;
  current: EnrichValues;
  meta: FieldMeta;
  found: Partial<EnrichValues>;
  sources: Partial<Record<EnrichField, string>>;
  others: WebsiteOwner[];
  now?: Date;
}): EnrichRow[] {
  const now = input.now ?? new Date();
  const rows: EnrichRow[] = [];
  for (const [field, label] of ENRICH_FIELDS) {
    const suggested = oneLine(input.found[field] ?? "", field === "description" ? 180 : 240);
    const source = input.sources[field] ? sourceUrl(input.sources[field]) : null;
    if (!suggested || !source) continue;
    const current = input.current[field]?.trim() ?? "";
    const at = input.meta[field]?.at;
    if (!fieldNeedsWork(current, at, now)) continue;
    let duplicate: EnrichRow["duplicate"] = null;
    if (field === "website") {
      const host = websiteHost(suggested);
      const match = host
        ? input.others.find((other) => other.id !== input.selfId && websiteHost(other.website) === host)
        : undefined;
      if (match) duplicate = { id: match.id, company: match.company };
    }
    rows.push({
      field,
      label,
      current,
      suggested,
      source,
      overwrite: Boolean(current),
      duplicate,
    });
  }
  return rows;
}

export function enrichFieldLabel(field: EnrichField): string {
  return LABELS[field];
}

export type EnrichPatch = {
  website: string | null;
  companyLinkedin: string | null;
  description: string | null;
  hq: string | null;
  employees: string | null;
  fundingRound: string | null;
  fundingAmount: string | null;
  fundingDate: string | null;
  investors: string | null;
  remotePolicy: string | null;
  openRoles: string | null;
  openRolesUrl: string | null;
  fieldMeta: FieldMeta;
};

export type EnrichCompanyResult = {
  id: string;
  company: string;
  rows: EnrichRow[];
  error: string | null;
};
