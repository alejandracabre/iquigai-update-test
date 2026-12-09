export type JobmcpRecommendation = "import" | "maybe" | "skip";

export type JobmcpRow = {
  company: string;
  website: string;
  roleTitle: string;
  location: string;
  remote: string;
  jobPostUrl: string;
  postedDate: string;
  salary: string;
  whyFit: string;
  recommendation: string;
  note: string;
};

export type PlannedRole = {
  title: string;
  location: string | null;
  remote: "yes" | null;
  url: string;
  postedDate: string | null;
  salary: string | null;
  whyFit: string | null;
  note: string | null;
  picked: boolean;
};

export type PlannedCard = {
  key: string;
  company: string;
  website: string;
  remote: "yes" | null;
  comp: string | null;
  description: string | null;
  notes: string | null;
  jobPostUrl: string | null;
  roles: PlannedRole[];
};

export function companyKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export type ExistingLead = {
  id: string;
  company: string | null;
  name: string;
  website: string | null;
  stage: string;
  closedReason: string | null;
  aliases: string[];
  urls: string[];
};

export type LeadPreview = {
  company: string;
  title: string;
  url: string;
  website: string;
  location: string | null;
  remote: "yes" | null;
  salary: string | null;
  postedDate: string | null;
  whyFit: string | null;
  note: string | null;
  recommendation: "import" | "maybe" | "skip";
  picked: boolean;
  status: "new" | "existing" | "duplicate" | "skip";
  recordId: string | null;
  stageLabel: string | null;
  groupKey: string;
};

export function previewLeads(rows: JobmcpRow[], existing: ExistingLead[]): LeadPreview[] {
  const knownUrls = new Set(existing.flatMap((record) => record.urls));
  return rows.map((row) => {
    const recommendation = recommendationOf(row.recommendation);
    const card = findCard(row, existing);
    const url = row.jobPostUrl.trim();
    const duplicate = url !== "" && knownUrls.has(url);
    const status = recommendation === "skip" ? "skip" : duplicate ? "duplicate" : card ? "existing" : "new";
    const company = card ? card.company || card.name : displayCompanyName(row.company);
    return {
      company,
      title: row.roleTitle.trim(),
      url,
      website: websiteOf(row.website),
      location: row.location.trim() || null,
      remote: row.remote.trim().toLowerCase() === "remote" ? "yes" : null,
      salary: row.salary.trim() || null,
      postedDate: /^\d{4}-\d{2}-\d{2}$/.test(row.postedDate.trim()) ? row.postedDate.trim() : null,
      whyFit: row.whyFit.trim() || null,
      note: row.note.trim() || null,
      recommendation,
      picked: recommendation === "import" && status !== "skip" && status !== "duplicate",
      status,
      recordId: card?.id ?? null,
      stageLabel: card ? stageLabel(card) : null,
      groupKey: hostOf(row.website) || companyKey(row.company),
    };
  });
}

export function previewCounts(rows: LeadPreview[]): { newCards: number; added: number; duplicates: number; unticked: number; skipped: number } {
  const chosen = rows.filter((row) => row.picked);
  return {
    newCards: new Set(chosen.filter((row) => row.status === "new").map((row) => row.groupKey)).size,
    added: chosen.filter((row) => row.status === "existing").length,
    duplicates: rows.filter((row) => row.status === "duplicate").length,
    unticked: rows.filter((row) => row.status !== "skip" && row.status !== "duplicate" && !row.picked).length,
    skipped: rows.filter((row) => row.status === "skip").length,
  };
}

function recommendationOf(value: string): "import" | "maybe" | "skip" {
  const text = value.trim().toLowerCase();
  if (text === "import" || text === "maybe") return text;
  return "skip";
}

function findCard(row: JobmcpRow, existing: ExistingLead[]): ExistingLead | null {
  const host = hostOf(row.website);
  const byHost = host ? existing.filter((record) => hostOf(record.website) === host) : [];
  if (byHost.length) return preferCard(byHost);
  const key = companyKey(row.company);
  const byName = existing.filter((record) => keysOf(record).includes(key));
  return byName.length ? preferCard(byName) : null;
}

function preferCard(cards: ExistingLead[]): ExistingLead {
  return cards.find((card) => card.stage !== "Discarded" && card.stage !== "Lost" && card.stage !== "Closed") ?? cards[0]!;
}

function keysOf(record: ExistingLead): string[] {
  return [record.company ?? "", record.name, ...record.aliases].map(companyKey).filter(Boolean);
}

function stageLabel(record: ExistingLead): string {
  const name = record.company || record.name;
  return record.closedReason ? `${name} · ${record.stage}, ${record.closedReason}` : `${name} · ${record.stage}`;
}

function displayCompanyName(value: string): string {
  return value.trim();
}

function websiteOf(value: string): string {
  const text = value.trim();
  if (!text) return "";
  return text.startsWith("http") ? text : `https://${text}`;
}

export function hostOf(value: string | null | undefined): string {
  if (!value) return "";
  try {
    return new URL(value.startsWith("http") ? value : `https://${value}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export function planJobmcp(rows: JobmcpRow[]): { cards: PlannedCard[]; skipped: string[] } {
  const groups = new Map<string, JobmcpRow[]>();
  const skipped: string[] = [];
  for (const row of rows) {
    const recommendation = row.recommendation.trim().toLowerCase();
    if (recommendation === "skip" || (recommendation !== "import" && recommendation !== "maybe")) {
      skipped.push(`${row.company}: ${row.roleTitle}`);
      continue;
    }
    const key = companyKey(row.company);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const cards = [...groups.entries()].map(([key, list]) => toCard(key, list));
  return { cards, skipped };
}

function toCard(key: string, rows: JobmcpRow[]): PlannedCard {
  const roles = rows.map(toRole);
  const picked = roles.filter((role) => role.picked);
  const salaries = [...new Set(roles.map((role) => role.salary).filter((salary): salary is string => Boolean(salary)))];
  const fits = [...new Set(roles.map((role) => role.whyFit).filter((fit): fit is string => Boolean(fit)))];
  // Rows for one company can disagree on casing. Prefer a name that is not all lowercase.
  const names = rows.map((row) => row.company.trim()).filter(Boolean);
  const raw = names.find((name) => name !== name.toLowerCase()) ?? names[0] ?? key;
  const company = raw;
  const alias = companyKey(raw) !== companyKey(company) ? raw : null;
  const notes = [alias, ...roles.filter((role) => role.note).map((role) => `${role.title}: ${role.note}`)].filter(Boolean).join("\n");
  const website = rows[0]?.website.trim() ?? "";
  return {
    key,
    company,
    website: website ? (website.startsWith("http") ? website : `https://${website}`) : "",
    remote: roles.every((role) => role.remote === "yes") ? "yes" : null,
    comp: salaries.length === 1 ? salaries[0]! : null,
    description: fits.join(". ") || null,
    notes: notes || null,
    jobPostUrl: picked.length === 1 ? picked[0]!.url : null,
    roles,
  };
}

function toRole(row: JobmcpRow): PlannedRole {
  const remote = row.remote.trim().toLowerCase() === "remote" ? "yes" : null;
  const posted = row.postedDate.trim();
  return {
    title: row.roleTitle.trim(),
    location: row.location.trim() || null,
    remote,
    url: row.jobPostUrl.trim(),
    postedDate: /^\d{4}-\d{2}-\d{2}$/.test(posted) ? posted : null,
    salary: row.salary.trim() || null,
    whyFit: row.whyFit.trim() || null,
    note: row.note.trim() || null,
    picked: row.recommendation.trim().toLowerCase() === "import",
  };
}
