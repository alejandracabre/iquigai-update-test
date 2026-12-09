import { db } from "@/lib/db";
import { leadSnapshot } from "@/lib/lead-quality";
import { DEFAULT_LEAD_RULES, ruleBreach, type LeadFacts, type LeadRules } from "@/lib/lead-rules";

export async function loadLeadRules(): Promise<LeadRules> {
  const row = await db.leadPreference.findUnique({ where: { id: 1 } });
  if (!row) return DEFAULT_LEAD_RULES;
  return {
    roleTitles: parseList(row.roleTitles),
    places: parseList(row.places),
    locationRule: row.remoteOnly,
    employeesMin: row.employeesMin,
    employeesMax: row.employeesMax,
    skipTerms: parseList(row.skipTerms),
    excludedIndustries: parseList(row.excludedIndustries),
    minimumComp: row.minimumComp,
    autoDisqualify: row.autoDisqualify,
    hireProvince: row.hireProvince || DEFAULT_LEAD_RULES.hireProvince,
    provinceRule: row.provinceRule,
  };
}

export async function saveLeadRules(rules: LeadRules): Promise<void> {
  const data = {
    roleTitles: JSON.stringify(rules.roleTitles.map((item) => item.trim()).filter(Boolean)),
    remoteOnly: rules.locationRule,
    places: JSON.stringify(rules.places.map((item) => item.trim()).filter(Boolean)),
    skipTerms: JSON.stringify(rules.skipTerms.map((item) => item.trim()).filter(Boolean)),
    autoDisqualify: rules.autoDisqualify,
    employeesMin: rules.employeesMin,
    employeesMax: rules.employeesMax,
    excludedIndustries: JSON.stringify(rules.excludedIndustries.map((item) => item.trim()).filter(Boolean)),
    minimumComp: rules.minimumComp,
    hireProvince: rules.hireProvince.trim() || DEFAULT_LEAD_RULES.hireProvince,
    provinceRule: rules.provinceRule,
  };
  await db.leadPreference.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
}

export async function dismissedRuleKeys(): Promise<string[]> {
  const rows = await db.leadRuleDismissal.findMany({ select: { key: true } });
  return rows.map((row) => row.key);
}

export async function dismissRule(key: string): Promise<void> {
  await db.leadRuleDismissal.upsert({ where: { key }, create: { key }, update: {} });
}

export async function leadExampleRows() {
  const rows = await db.leadFeedback.findMany({ orderBy: { createdAt: "desc" }, take: 500 });
  return rows.map((row) => ({
    verdict: row.verdict,
    reasons: parseList(row.reasons),
    source: row.source,
    createdAt: row.createdAt.toISOString(),
    snapshot: parseSnapshot(row.snapshot),
  }));
}

export async function enforceLeadRules(record: LeadFacts & { id: string; name: string; company: string | null; stage: string }): Promise<void> {
  if (record.stage !== "Lead") return;
  const rules = await loadLeadRules();
  const reason = ruleBreach(record, rules);
  if (!reason || !rules.autoDisqualify) return;
  const snapshot = leadSnapshot({
    company: record.company,
    name: record.name,
    role: record.role,
    description: null,
    fundingRound: null,
    fundingDate: null,
    employees: record.employees,
    pmCount: null,
    hq: record.hq,
    remote: record.remote,
    comp: record.comp,
    matchRate: null,
  });
  await db.record.update({ where: { id: record.id }, data: { disqualifiedAt: new Date() } });
  await db.leadFeedback.create({
    data: {
      recordId: record.id,
      pipeline: record.pipeline,
      verdict: "bad",
      reasons: JSON.stringify([reason]),
      source: "manual",
      snapshot,
    },
  });
}

function parseList(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function parseSnapshot(value: string): { fundingRound?: string | null; employees?: string | null; remote?: string | null; industry?: string | null; comp?: string | null } {
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    return {
      fundingRound: typeof parsed.fundingRound === "string" ? parsed.fundingRound : null,
      employees: typeof parsed.employees === "string" ? parsed.employees : null,
      remote: typeof parsed.remote === "string" ? parsed.remote : null,
      industry: typeof parsed.industry === "string" ? parsed.industry : null,
      comp: typeof parsed.comp === "string" ? parsed.comp : null,
    };
  } catch {
    return {};
  }
}
