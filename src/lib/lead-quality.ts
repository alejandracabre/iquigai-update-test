import { stepRank } from "@/lib/steps";

export const JOB_DISQUALIFY_REASONS = [
  "Not a PM role",
  "Too junior",
  "Too senior / exec only",
  "Not remote",
  "Location or visa",
  "Comp too low",
  "Company too early",
  "Company too big / corporate",
  "Industry not for me",
  "No product team",
  "Bad reviews or culture",
  "Duplicate",
  "Already applied",
  "Other",
] as const;

export const FRACTIONAL_DISQUALIFY_REASONS = [
  "Too small / no budget",
  "Wants full-time hire",
  "Not my expertise",
  "Industry not for me",
  "Agency or competitor",
  "No product leader to work with",
  "Duplicate",
  "Other",
] as const;

export const EXAMPLE_BAD_REASON = "Not eligible";
export const EXAMPLE_GOOD_REASON = "Got a real conversation";

export type ExampleCard = {
  id: string;
  pipeline: string;
  stage: string;
  step: string | null;
  furthestStep: string | null;
  closedReason: string | null;
  roundCount?: number;
};

export function isNotEligibleExample(record: ExampleCard): boolean {
  return record.pipeline === "job" && record.stage === "Discarded" && record.closedReason === EXAMPLE_BAD_REASON;
}

export function reachedConversation(record: ExampleCard): boolean {
  if (record.stage === "In progress" || record.stage === "Offer" || record.stage === "Closed") return true;
  if (stepRank(record.furthestStep) >= stepRank("Screening")) return true;
  if ((record.roundCount ?? 0) > 0) return true;
  return false;
}

export function leadExampleSets<T extends ExampleCard>(records: T[]): { bad: T[]; good: T[] } {
  const bad = records.filter(isNotEligibleExample);
  const badIds = new Set(bad.map((record) => record.id));
  const good = records.filter((record) => !badIds.has(record.id) && reachedConversation(record));
  return { bad, good };
}

export const GOOD_LEAD_REASONS = [
  "Great industry",
  "Right stage",
  "Strong match",
  "Warm intro possible",
  "Remote friendly",
  "Good comp",
  "Other",
] as const;

export function countsInFunnel(record: { disqualifiedAt?: string | Date | null }): boolean {
  return !record.disqualifiedAt;
}

export function leadSnapshot(record: {
  company: string | null;
  name: string;
  role: string | null;
  description: string | null;
  fundingRound: string | null;
  fundingDate: Date | null;
  employees: string | null;
  pmCount: string | null;
  hq: string | null;
  remote: string | null;
  comp: string | null;
  matchRate: number | null;
}): string {
  return JSON.stringify({
    company: record.company || record.name,
    role: record.role,
    industry: null,
    whatTheyDo: record.description,
    fundingRound: record.fundingRound,
    fundingDate: record.fundingDate ? record.fundingDate.toISOString().slice(0, 10) : null,
    employees: record.employees,
    pmCount: record.pmCount,
    hq: record.hq,
    remote: record.remote,
    comp: record.comp,
    matchRate: record.matchRate,
  });
}

export function disqualifyReasons(pipeline: string): readonly string[] {
  return pipeline === "fractional" ? FRACTIONAL_DISQUALIFY_REASONS : JOB_DISQUALIFY_REASONS;
}

export function cleanReasons(pipeline: string, verdict: "good" | "bad", reasons: string[]): string[] {
  const allowed = new Set<string>(verdict === "good" ? GOOD_LEAD_REASONS : disqualifyReasons(pipeline));
  const unique: string[] = [];
  let needsOther = false;
  let wroteOther = false;
  for (const raw of reasons) {
    const reason = raw.trim().replace(/\s+/g, " ");
    if (!reason) continue;
    if (reason === "Other") {
      needsOther = true;
      continue;
    }
    if (reason.startsWith("Other:")) {
      const custom = reason.slice("Other:".length).trim();
      if (!custom) throw new Error("Add the other reason.");
      if (custom.length > 80) throw new Error("Keep the other reason under 80 characters.");
      if (!unique.includes(custom)) unique.push(custom);
      wroteOther = true;
      continue;
    }
    if (allowed.has(reason) && !unique.includes(reason)) unique.push(reason);
  }
  if (needsOther && !wroteOther) throw new Error("Add the other reason.");
  if (verdict === "bad" && unique.length === 0) throw new Error("Choose at least one reason.");
  return unique;
}
