import type { LeadRules } from "@/lib/lead-rules";

export const MIN_BAD_EXAMPLES = 10;
export const SCORING_MODEL_DEFAULT = "claude-haiku-5-5";

// Base input and output, USD per million tokens, from Anthropic's pricing page on 4 Dec 2026.
// A lead prompt is a few thousand tokens, so Haiku 5.5 uses the rate for prompts up to 100,000 tokens.
const MODEL_RATES: { id: string; inputPerMillion: number; outputPerMillion: number }[] = [
  { id: "claude-haiku-5-5", inputPerMillion: 0.1, outputPerMillion: 0.5 },
  { id: "claude-haiku-4-5", inputPerMillion: 1, outputPerMillion: 5 },
  { id: "claude-sonnet-5-5", inputPerMillion: 2, outputPerMillion: 10 },
  { id: "claude-sonnet-5", inputPerMillion: 2, outputPerMillion: 10 },
  { id: "claude-sonnet-4-6", inputPerMillion: 3, outputPerMillion: 15 },
  { id: "claude-sonnet-4-5", inputPerMillion: 3, outputPerMillion: 15 },
  { id: "claude-sonnet-4", inputPerMillion: 3, outputPerMillion: 15 },
  { id: "claude-opus-5-5", inputPerMillion: 4, outputPerMillion: 20 },
  { id: "claude-opus-5", inputPerMillion: 5, outputPerMillion: 25 },
  { id: "claude-opus-4-8", inputPerMillion: 5, outputPerMillion: 25 },
  { id: "claude-opus-4-7", inputPerMillion: 5, outputPerMillion: 25 },
  { id: "claude-opus-4-6", inputPerMillion: 5, outputPerMillion: 25 },
  { id: "claude-opus-4-5", inputPerMillion: 5, outputPerMillion: 25 },
  { id: "claude-opus-4-1", inputPerMillion: 15, outputPerMillion: 75 },
  { id: "claude-opus-4", inputPerMillion: 15, outputPerMillion: 75 },
  { id: "claude-fable-5-2", inputPerMillion: 8, outputPerMillion: 40 },
  { id: "claude-mythos-5-2", inputPerMillion: 8, outputPerMillion: 40 },
];
const INPUT_TOKENS: [number, number] = [2000, 5000];
const OUTPUT_TOKENS: [number, number] = [60, 120];

export type LeadVerdictGuess = "good" | "bad" | "unsure";
export type LeadConfidence = "low" | "high";

export type LeadScoreResult = {
  score: number | null;
  verdict: LeadVerdictGuess;
  reasons: string[];
  confidence: LeadConfidence;
  usedModel: boolean;
};

export type ScoreExample = {
  verdict: string;
  reasons: string[];
  company: string;
  role: string;
  employees: string | null;
  remote: string | null;
  fundingRound: string | null;
  comp: string | null;
};

export type ScoreLeadFacts = {
  company: string;
  role: string;
  description: string | null;
  remote: string | null;
  hq: string | null;
  employees: string | null;
  comp: string | null;
  fundingRound: string | null;
};

export function scoringModel(value = process.env.ANTHROPIC_SCORING_MODEL): string {
  const name = value?.trim();
  return name || SCORING_MODEL_DEFAULT;
}

export function modelRate(model: string, inputTokens = 0): { inputPerMillion: number; outputPerMillion: number } | null {
  const name = model.trim().toLowerCase();
  const ranked = [...MODEL_RATES].sort((left, right) => right.id.length - left.id.length);
  const row = ranked.find((item) => name === item.id || name.startsWith(`${item.id}-`));
  if (!row) return null;
  if (row.id === "claude-haiku-5-5" && inputTokens > 100_000) return { inputPerMillion: 0.5, outputPerMillion: 2.5 };
  return { inputPerMillion: row.inputPerMillion, outputPerMillion: row.outputPerMillion };
}

export function decideLeadScore(input: { badExampleCount: number; rule: string | null }): LeadScoreResult | "ask-model" {
  if (input.rule) {
    return {
      score: 10,
      verdict: "bad",
      reasons: [input.rule, "This lead breaks a rule you set."],
      confidence: "high",
      usedModel: false,
    };
  }
  if (input.badExampleCount < MIN_BAD_EXAMPLES) {
    return {
      score: null,
      verdict: "unsure",
      reasons: ["Fewer than 10 disqualified examples, so this is not a confident score."],
      confidence: "low",
      usedModel: false,
    };
  }
  return "ask-model";
}

export function leadScoreFromModel(parsed: { score: number; verdict: LeadVerdictGuess; reasons: [string, string] }): LeadScoreResult {
  return {
    score: parsed.score,
    verdict: parsed.verdict,
    reasons: parsed.reasons,
    confidence: "high",
    usedModel: true,
  };
}

export function parseLeadScore(raw: string): { score: number; verdict: LeadVerdictGuess; reasons: [string, string] } | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const row = parsed as Record<string, unknown>;
  const score = typeof row.score === "number" ? Math.round(row.score) : Number.NaN;
  const verdict = row.verdict === "good" || row.verdict === "bad" || row.verdict === "unsure" ? row.verdict : null;
  const reasons = Array.isArray(row.reasons)
    ? row.reasons.filter((item): item is string => typeof item === "string").map(plain).filter(Boolean).slice(0, 2)
    : [];
  if (!Number.isInteger(score) || score < 0 || score > 100 || !verdict || reasons.length !== 2) return null;
  return { score, verdict, reasons: [reasons[0], reasons[1]] };
}

export function leadScorePrompt(input: {
  rules: LeadRules;
  likes: string[];
  good: ScoreExample[];
  bad: ScoreExample[];
  lead: ScoreLeadFacts;
}): string {
  const lines = [
    "Score this lead from 0 to 100 for the preferences below.",
    "Reply with JSON only: {\"score\":0,\"verdict\":\"unsure\",\"reasons\":[\"\",\"\"]}.",
    "verdict is good, bad, or unsure. reasons is exactly 2 short sentences. No em dashes.",
    "",
    `Role must contain: ${input.rules.roleTitles.join(", ") || "none"}`,
    `Location rule: ${input.rules.locationRule ? "on" : "off"}`,
    `Places: ${input.rules.places.join(", ") || "none"}`,
    `Skip: ${input.rules.skipTerms.join(", ") || "none"}`,
    `Employees: ${input.rules.employeesMin ?? "none"} to ${input.rules.employeesMax ?? "none"}`,
    `Excluded industries: ${input.rules.excludedIndustries.join(", ") || "none"}`,
    `Minimum comp: ${input.rules.minimumComp ?? "none"}`,
    "",
    "What I like:",
    ...(input.likes.length ? input.likes : ["No pattern yet."]),
    "",
    "Good examples:",
    ...exampleLines(input.good),
    "",
    "Bad examples:",
    ...exampleLines(input.bad),
    "",
    "Lead:",
    `Company: ${input.lead.company}`,
    `Role: ${input.lead.role || "unknown"}`,
    `Remote: ${input.lead.remote || "unknown"}`,
    `HQ: ${input.lead.hq || "unknown"}`,
    `Employees: ${input.lead.employees || "unknown"}`,
    `Comp: ${input.lead.comp || "unknown"}`,
    `Funding: ${input.lead.fundingRound || "unknown"}`,
    `About: ${input.lead.description?.slice(0, 500) || "unknown"}`,
  ];
  return lines.join("\n");
}

export function rescoreNote(input: { leads: number; modelCalls: number; badExamples: number; ruleSkips: number }): string {
  if (input.leads === 0) return "No leads on the board to rescore.";
  if (input.badExamples < MIN_BAD_EXAMPLES) {
    const rules = input.ruleSkips ? ` ${input.ruleSkips} break a rule and get a rule score instead.` : "";
    return `Fewer than 10 bad examples, so this marks them low confidence and does not call the model.${rules}`;
  }
  const rules = input.ruleSkips ? ` ${input.ruleSkips} break a rule and skip the model.` : "";
  return `${input.modelCalls} of ${input.leads} would call the model.${rules}`;
}

export function rescoreEstimate(modelCalls: number, model = scoringModel()): { modelCalls: number; low: number | null; high: number | null } {
  const count = Math.max(0, Math.floor(modelCalls));
  if (count === 0) return { modelCalls: 0, low: 0, high: 0 };
  const rate = modelRate(model, INPUT_TOKENS[1]);
  if (!rate) return { modelCalls: count, low: null, high: null };
  const cost = (input: number, output: number) => (input * rate.inputPerMillion + output * rate.outputPerMillion) / 1_000_000;
  return {
    modelCalls: count,
    low: cost(INPUT_TOKENS[0], OUTPUT_TOKENS[0]) * count,
    high: cost(INPUT_TOKENS[1], OUTPUT_TOKENS[1]) * count,
  };
}

export function formatScoreCost(value: number | null): string {
  if (value === null) return "cost unknown";
  if (!(value > 0)) return "$0.00";
  if (value < 0.01) return "< $0.01";
  return `$${value.toFixed(2)}`;
}

export function scoringCost(usage: { inputTokens: number; outputTokens: number }, model = scoringModel()): number | null {
  const rate = modelRate(model, usage.inputTokens);
  if (!rate) return null;
  return (usage.inputTokens * rate.inputPerMillion + usage.outputTokens * rate.outputPerMillion) / 1_000_000;
}

export type QualityRow = {
  verdict: string;
  source: string;
  agentGuess: string | null;
  createdAt: string;
};

export type QualityReport = {
  sources: { source: string; good: number; total: number; percent: number }[];
  last30: { hit: number; total: number; percent: number } | null;
  last90: { hit: number; total: number; percent: number } | null;
};

export function leadQualityReport(rows: QualityRow[], now: Date): QualityReport {
  const groups = new Map<string, { good: number; total: number }>();
  for (const row of rows) {
    if (row.verdict !== "good" && row.verdict !== "bad") continue;
    const group = groups.get(row.source) ?? { good: 0, total: 0 };
    group.total += 1;
    if (row.verdict === "good") group.good += 1;
    groups.set(row.source, group);
  }
  const sources = [...groups.entries()]
    .map(([source, group]) => ({
      source,
      good: group.good,
      total: group.total,
      percent: Math.round((100 * group.good) / group.total),
    }))
    .sort((a, b) => a.source.localeCompare(b.source));
  return {
    sources,
    last30: accuracy(rows, now, 30),
    last90: accuracy(rows, now, 90),
  };
}

export function sortQueueByScore<T extends { kind: string; leadScore: number | null }>(items: T[]): T[] {
  const leads = items.filter((item) => item.kind === "new_lead");
  const rest = items.filter((item) => item.kind !== "new_lead");
  leads.sort((a, b) => numberDesc(a.leadScore, b.leadScore));
  return [...leads, ...rest];
}

export function parseLeadReasons(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function carriedLeadScore(
  suggestion: { leadScore: number | null; leadVerdict: string | null; leadReasons: string; leadConfidence: string | null },
  scored: { company: string; role: string },
  next: { company: string; role: string },
): { leadScore: number | null; leadVerdict: string | null; leadReasons: string; leadConfidence: string | null } | null {
  if (!suggestion.leadVerdict) return null;
  if (!sameLeadIdentity(scored, next)) return null;
  return {
    leadScore: suggestion.leadScore,
    leadVerdict: suggestion.leadVerdict,
    leadReasons: suggestion.leadReasons,
    leadConfidence: suggestion.leadConfidence,
  };
}

export function sameLeadIdentity(left: { company: string; role: string }, right: { company: string; role: string }): boolean {
  return left.company.trim().toLowerCase() === right.company.trim().toLowerCase() && left.role.trim().toLowerCase() === right.role.trim().toLowerCase();
}

function accuracy(rows: QualityRow[], now: Date, days: number): { hit: number; total: number; percent: number } | null {
  const since = now.getTime() - days * 24 * 60 * 60 * 1000;
  const judged = rows.filter((row) => {
    const at = Date.parse(row.createdAt);
    return at >= since && (row.agentGuess === "good" || row.agentGuess === "bad") && (row.verdict === "good" || row.verdict === "bad");
  });
  if (!judged.length) return null;
  const hit = judged.filter((row) => row.agentGuess === row.verdict).length;
  return { hit, total: judged.length, percent: Math.round((100 * hit) / judged.length) };
}

function exampleLines(rows: ScoreExample[]): string[] {
  if (!rows.length) return ["None."];
  return rows.map((row) => {
    const bits = [row.company, row.role, row.fundingRound, row.employees, row.remote, row.comp].filter(Boolean);
    return `${row.verdict}: ${bits.join(", ")}. ${row.reasons.join("; ")}`;
  });
}

function numberDesc(left: number | null, right: number | null): number {
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return right - left;
}

function plain(value: string): string {
  return value.replaceAll("—", ", ").replaceAll("–", ", ").replace(/\s+/g, " ").trim();
}
