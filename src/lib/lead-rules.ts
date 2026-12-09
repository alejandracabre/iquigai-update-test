export type LeadRules = {
  roleTitles: string[];
  places: string[];
  locationRule: boolean;
  employeesMin: number | null;
  employeesMax: number | null;
  skipTerms: string[];
  excludedIndustries: string[];
  minimumComp: number | null;
  autoDisqualify: boolean;
  hireProvince: string;
  provinceRule: boolean;
};

export type LeadFacts = {
  pipeline: string;
  role: string | null;
  company: string | null;
  description: string | null;
  remote: string | null;
  hq: string | null;
  remotePolicy: string | null;
  employees: string | null;
  industry: string | null;
  comp: string | null;
  posting?: string | null;
};

export type ExampleRow = {
  verdict: string;
  reasons: string[];
  source: string;
  createdAt: string;
  snapshot: {
    fundingRound?: string | null;
    employees?: string | null;
    remote?: string | null;
    industry?: string | null;
    comp?: string | null;
  };
};

export type RuleSuggestion = { key: string; text: string; patch: Partial<LeadRules> };

export const DEFAULT_LEAD_RULES: LeadRules = {
  roleTitles: ["Senior", "Staff", "Principal", "Lead", "Group PM", "Head of Product", "Director of Product"],
  places: ["Montreal", "Quebec"],
  locationRule: true,
  employeesMin: null,
  employeesMax: null,
  skipTerms: ["product marketing", "product designer", "project manager", "product owner", "agency", "crypto"],
  excludedIndustries: [],
  minimumComp: null,
  autoDisqualify: false,
  hireProvince: "Quebec",
  provinceRule: true,
};

const DAY = 24 * 60 * 60 * 1000;

export function ruleBreach(facts: LeadFacts, rules: LeadRules): string | null {
  const skipped = skipBreach(facts, rules);
  if (skipped) return skipped;
  const role = (facts.role ?? "").trim();
  if (facts.pipeline !== "fractional" && role && rules.roleTitles.length && !titleMatches(role, rules.roleTitles)) {
    return `Rule: role must contain ${rules.roleTitles.join(", ")}`;
  }
  const location = locationBreach(facts, rules);
  if (location) return location;
  const province = provinceBreach(facts, rules);
  if (province) return province;
  const size = employeeBounds(facts.employees);
  if (size && rules.employeesMin != null && size.high < rules.employeesMin) {
    return `Rule: employees at least ${rules.employeesMin}`;
  }
  if (size && rules.employeesMax != null && size.low > rules.employeesMax) {
    return `Rule: employees at most ${rules.employeesMax}`;
  }
  const industry = (facts.industry ?? "").trim().toLowerCase();
  if (industry && rules.excludedIndustries.some((item) => item.trim().toLowerCase() === industry)) {
    return `Rule: industry not ${facts.industry?.trim()}`;
  }
  const comp = annualComp(facts.comp);
  if (comp != null && rules.minimumComp != null && comp < rules.minimumComp) {
    return `Rule: comp at least ${rules.minimumComp}`;
  }
  return null;
}

export function suggestRules(rows: ExampleRow[], dismissed: string[], now: Date): RuleSuggestion[] {
  const since = now.getTime() - 60 * DAY;
  const recent = rows.filter((row) => row.verdict === "bad" && Date.parse(row.createdAt) >= since);
  const counts = new Map<string, ExampleRow[]>();
  for (const row of recent) {
    for (const reason of row.reasons) {
      const list = counts.get(reason) ?? [];
      list.push(row);
      counts.set(reason, list);
    }
  }
  const hidden = new Set(dismissed);
  const suggestions: RuleSuggestion[] = [];
  const add = (suggestion: RuleSuggestion) => {
    if (!hidden.has(suggestion.key) && (counts.get(suggestion.key.split(":")[0])?.length ?? 0) >= 5) suggestions.push(suggestion);
  };
  const count = (reason: string) => counts.get(reason)?.length ?? 0;
  if (count("Not remote") >= 5) {
    add({ key: "Not remote", text: `You disqualified ${count("Not remote")} leads as Not remote. Add a rule: remote in Canada or worldwide?`, patch: { locationRule: true } });
  }
  if (count("Too junior") >= 5) {
    add({
      key: "Too junior",
      text: `You disqualified ${count("Too junior")} leads as Too junior. Add a rule: role must contain Senior, Staff, Principal, Lead, Group PM, Head of Product, or Director of Product?`,
      patch: { roleTitles: DEFAULT_LEAD_RULES.roleTitles },
    });
  }
  const early = counts.get("Company too early") ?? [];
  if (early.length >= 5) {
    add({
      key: "Company too early",
      text: `You disqualified ${early.length} companies as too early. Add a rule: employees at least 20?`,
      patch: { employeesMin: 20 },
    });
  }
  const big = counts.get("Company too big / corporate") ?? [];
  if (big.length >= 5) {
    add({
      key: "Company too big / corporate",
      text: `You disqualified ${big.length} companies as too big. Add a rule: employees at most 2000?`,
      patch: { employeesMax: 2000 },
    });
  }
  const lowComp = counts.get("Comp too low") ?? [];
  if (lowComp.length >= 5) {
    add({
      key: "Comp too low",
      text: `You disqualified ${lowComp.length} leads as Comp too low. Add a rule: comp at least 150000?`,
      patch: { minimumComp: 150000 },
    });
  }
  const industries = new Map<string, number>();
  for (const row of counts.get("Industry not for me") ?? []) {
    const name = row.snapshot.industry?.trim();
    if (!name) continue;
    industries.set(name, (industries.get(name) ?? 0) + 1);
  }
  const topIndustry = [...industries.entries()].sort((a, b) => b[1] - a[1])[0];
  if ((counts.get("Industry not for me")?.length ?? 0) >= 5 && topIndustry && topIndustry[1] >= 5) {
    add({
      key: `Industry not for me:${topIndustry[0].toLowerCase()}`,
      text: `You disqualified ${topIndustry[1]} ${topIndustry[0]} leads. Add a rule: exclude ${topIndustry[0]}?`,
      patch: { excludedIndustries: [topIndustry[0]] },
    });
  }
  return suggestions;
}

export function likeLines(rows: ExampleRow[]): string[] {
  const groups = new Map<string, { good: number; bad: number }>();
  const add = (label: string, verdict: string) => {
    const group = groups.get(label) ?? { good: 0, bad: 0 };
    if (verdict === "good") group.good += 1;
    else if (verdict === "bad") group.bad += 1;
    else return;
    groups.set(label, group);
  };
  for (const row of rows) {
    const funding = row.snapshot.fundingRound?.trim();
    if (funding) add(funding, row.verdict);
    const band = employeeBand(row.snapshot.employees ?? null);
    if (band) add(band, row.verdict);
    if (row.snapshot.remote) add(row.snapshot.remote === "yes" || /remote/i.test(row.snapshot.remote) ? "Remote" : row.snapshot.remote, row.verdict);
    if (row.source) add(row.source, row.verdict);
  }
  return [...groups.entries()]
    .filter(([, group]) => group.good + group.bad >= 3)
    .map(([label, group]) => `${label}: ${group.good} of ${group.good + group.bad} good`);
}

function skipBreach(facts: LeadFacts, rules: LeadRules): string | null {
  const role = fold(facts.role ?? "");
  const about = fold([facts.company, facts.industry, facts.description].filter(Boolean).join(" "));
  for (const term of rules.skipTerms) {
    const clean = fold(term);
    if (!clean) continue;
    if (clean === "product owner") {
      if (productOwnerOnly(role)) return "Rule: product owner only";
      continue;
    }
    if (clean === "agency" || clean === "agencies") {
      if (/\bagenc(y|ies)\b/.test(`${role} ${about}`)) return "Rule: agency";
      continue;
    }
    if (clean === "crypto") {
      if (/\bcrypto\b|\bcryptocurrency\b/.test(`${role} ${about}`)) return "Rule: crypto";
      continue;
    }
    if (phrase(role, clean)) return `Rule: ${clean}`;
  }
  return null;
}

function productOwnerOnly(role: string): boolean {
  if (!/\bproduct owner\b/.test(role)) return false;
  return !/\bproduct manager\b/.test(role) && !/\bpm\b/.test(role);
}

function titleMatches(role: string, titles: string[]): boolean {
  const folded = fold(role);
  return titles.some((title) => {
    const clean = fold(title);
    if (!clean) return false;
    if (clean === "group pm") return /\bgroup\s+pm\b/.test(folded) || /\bgroup product manager\b/.test(folded);
    if (clean.includes(" ")) return folded.includes(clean);
    return new RegExp(`\\b${escapeRegExp(clean)}\\b`, "i").test(folded);
  });
}

const PROVINCES: { code: string; names: string[] }[] = [
  { code: "AB", names: ["alberta"] },
  { code: "BC", names: ["british columbia"] },
  { code: "MB", names: ["manitoba"] },
  { code: "NB", names: ["new brunswick"] },
  { code: "NL", names: ["newfoundland"] },
  { code: "NS", names: ["nova scotia"] },
  { code: "NT", names: ["northwest territories"] },
  { code: "NU", names: ["nunavut"] },
  { code: "ON", names: ["ontario"] },
  { code: "PE", names: ["prince edward island"] },
  { code: "QC", names: ["quebec"] },
  { code: "SK", names: ["saskatchewan"] },
  { code: "YT", names: ["yukon"] },
];

function provinceBreach(facts: LeadFacts, rules: LeadRules): string | null {
  if (!rules.provinceRule) return null;
  const province = rules.hireProvince.trim();
  if (!province) return null;
  const text = [facts.posting, facts.description, facts.remotePolicy].filter(Boolean).join("\n");
  if (!excludesProvince(text, province)) return null;
  return `Rule: must hire in ${province}`;
}

export function excludesProvince(text: string, province: string): boolean {
  const home = resolveProvince(province);
  if (!home || !text.trim()) return false;
  const folded = fold(text);
  if (home.names.some((name) => explicitExclusion(folded, name))) return true;
  return allowListExcludes(text, folded, home.code);
}

function explicitExclusion(folded: string, name: string): boolean {
  const patterns = [
    `excluding ${name}`,
    `except ${name}`,
    `except for ${name}`,
    `outside ${name}`,
    `outside of ${name}`,
    `not in ${name}`,
    `not available in ${name}`,
    `not open to ${name}`,
    `no ${name}`,
    `${name} residents are not`,
    `${name} is not eligible`,
    `not eligible in ${name}`,
    `ineligible in ${name}`,
    `cannot be based in ${name}`,
    `must not be in ${name}`,
  ];
  return patterns.some((pattern) => folded.includes(pattern));
}

function allowListExcludes(text: string, folded: string, home: string): boolean {
  const hits = provinceHits(text, folded);
  const clusters: { start: number; end: number; codes: Set<string> }[] = [];
  for (const hit of hits) {
    const last = clusters[clusters.length - 1];
    if (last && hit.index - last.end < 40) {
      last.end = hit.index + 2;
      last.codes.add(hit.code);
    } else {
      clusters.push({ start: hit.index, end: hit.index + 2, codes: new Set([hit.code]) });
    }
  }
  return clusters.some((cluster) => {
    if (cluster.codes.has(home)) return false;
    const window = folded.slice(Math.max(0, cluster.start - 60), Math.min(folded.length, cluster.end + 60));
    const cue = /\bonly\b|\bmust\b|\blocated\b|\bbased in\b|\bresidents?\b|\beligible\b|\bopen to\b|\bavailable in\b|\bhiring\b|\bwe hire\b|\bcandidates\b/.test(window);
    if (!cue) return false;
    return cluster.codes.size >= 2 || /\bonly\b/.test(window);
  });
}

function provinceHits(text: string, folded: string): { index: number; code: string }[] {
  const hits: { index: number; code: string }[] = [];
  for (const province of PROVINCES) {
    for (const name of province.names) {
      let from = 0;
      while (from < folded.length) {
        const at = folded.indexOf(name, from);
        if (at < 0) break;
        if (wordAt(folded, at, name.length)) hits.push({ index: at, code: province.code });
        from = at + name.length;
      }
    }
    for (const match of text.matchAll(new RegExp(`\\b${province.code}\\b`, "g"))) {
      hits.push({ index: match.index ?? 0, code: province.code });
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

function wordAt(text: string, index: number, length: number): boolean {
  const before = index === 0 || !/[a-z0-9]/i.test(text[index - 1] ?? "");
  const after = index + length >= text.length || !/[a-z0-9]/i.test(text[index + length] ?? "");
  return before && after;
}

function resolveProvince(value: string): { code: string; names: string[] } | null {
  const folded = fold(value.trim());
  return PROVINCES.find((province) => province.code.toLowerCase() === folded || province.names.includes(folded)) ?? null;
}

function locationBreach(facts: LeadFacts, rules: LeadRules): string | null {
  if (!rules.locationRule) return null;
  const blob = fold([facts.hq, facts.remotePolicy].filter(Boolean).join(" "));
  if (rules.places.some((place) => word(blob, fold(place)))) return null;
  const remote = facts.remote === "yes" || /\bremote\b/.test(blob);
  const canada = /\bcanada\b|\bcanadian\b/.test(blob);
  const worldwide = /\bworldwide\b|\bglobal\b|\banywhere\b/.test(blob);
  const us = /\bunited states\b|\busa\b|\bu\.s\b|\bus only\b/.test(blob) || /\b(new york|san francisco|seattle|austin|boston|california)\b/.test(blob);
  const other = /\b(london|united kingdom|\buk\b|germany|berlin|france|paris|india|australia|singapore|dublin|amsterdam)\b/.test(blob);
  if (remote) {
    if (!blob || worldwide || canada || (us && canada)) return null;
    if (us || other) return "Rule: location";
    return null;
  }
  const onsite = facts.remote === "onsite" || facts.remote === "hybrid" || facts.remote === "no" || /\bonsite\b|\bhybrid\b/.test(blob);
  if (onsite && blob) return "Rule: location";
  return null;
}

function phrase(text: string, value: string): boolean {
  if (!text || !value) return false;
  return new RegExp(`\\b${escapeRegExp(value)}\\b`, "i").test(text);
}

function word(text: string, value: string): boolean {
  return phrase(text, value);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function employeeBounds(value: string | null): { low: number; high: number } | null {
  if (!value) return null;
  const numbers = [...value.replace(/,/g, "").matchAll(/\d+/g)].map((match) => Number(match[0])).filter((number) => number > 0);
  if (!numbers.length) return null;
  return { low: Math.min(...numbers), high: Math.max(...numbers) };
}

function employeeBand(value: string | null): string | null {
  const size = employeeBounds(value);
  if (!size) return null;
  const mid = (size.low + size.high) / 2;
  if (mid < 20) return "Under 20 people";
  if (mid <= 50) return "20 to 50 people";
  if (mid <= 200) return "51 to 200 people";
  if (mid <= 500) return "201 to 500 people";
  if (mid <= 2000) return "501 to 2000 people";
  return "Over 2000 people";
}

function annualComp(value: string | null): number | null {
  if (!value) return null;
  const match = value.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*([kK])?/);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  if (match[2]) return Math.round(amount * 1000);
  if (amount >= 1000) return Math.round(amount);
  return null;
}
