import { monthSpend, recordAiRun } from "@/lib/ai-spend";
import { anthropicApiKey } from "@/lib/anthropic-key";
import { spendBlock } from "@/lib/ai-prices";
import { db } from "@/lib/db";
import {
  decideLeadScore,
  parseLeadReasons,
  rescoreEstimate,
  rescoreNote,
  type LeadScoreResult,
  type ScoreExample,
  type ScoreLeadFacts,
} from "@/lib/lead-score";
import { likeLines, ruleBreach, type LeadFacts } from "@/lib/lead-rules";
import { leadExampleRows, loadLeadRules } from "@/lib/lead-rules-store";
import { askLeadScore } from "@/lib/lead-score-ai";

type ScoreContext = {
  rules: Awaited<ReturnType<typeof loadLeadRules>>;
  likes: string[];
  good: ScoreExample[];
  bad: ScoreExample[];
  badCount: number;
};

const leadSelect = {
  id: true,
  stage: true,
  pipeline: true,
  name: true,
  company: true,
  role: true,
  description: true,
  remote: true,
  hq: true,
  remotePolicy: true,
  employees: true,
  comp: true,
  fundingRound: true,
  jobText: true,
  disqualifiedAt: true,
} as const;

export async function scoreNewLead(id: string): Promise<void> {
  const record = await db.record.findUnique({ where: { id }, select: leadSelect });
  if (!record || record.stage !== "Lead" || record.disqualifiedAt) return;
  const context = await scoringContext();
  const outcome = await computeScore(context, factsOf(record));
  await db.record.update({ where: { id }, data: stored(outcome.result) });
  if (outcome.result.usedModel) {
    const priced = pricedRun("New lead", outcome.cost);
    await recordAiRun({ kind: "lead-quality", items: 1, costUsd: priced.costUsd, note: priced.note });
  }
}

export async function scoreNewSuggestion(id: string): Promise<void> {
  const suggestion = await db.suggestion.findUnique({ where: { id } });
  if (!suggestion || suggestion.kind !== "new_lead" || suggestion.status !== "pending") return;
  const payload = readPayload(suggestion.payload);
  const context = await scoringContext();
  const outcome = await computeScore(context, {
    facts: {
      pipeline: payload.pipeline === "fractional" ? "fractional" : "job",
      role: payload.role || null,
      company: payload.company || null,
      description: payload.quote || null,
      remote: null,
      hq: null,
      remotePolicy: null,
      employees: null,
      industry: null,
      comp: null,
    },
    lead: {
      company: payload.company || "Unknown",
      role: payload.role || "",
      description: payload.quote || null,
      remote: null,
      hq: null,
      employees: null,
      comp: null,
      fundingRound: null,
    },
  });
  await db.suggestion.update({ where: { id }, data: stored(outcome.result) });
  if (outcome.result.usedModel) {
    const priced = pricedRun("New suggestion", outcome.cost);
    await recordAiRun({ kind: "lead-quality", items: 1, costUsd: priced.costUsd, note: priced.note });
  }
}

export async function previewLeadRescore() {
  const [leads, context, spend] = await Promise.all([
    db.record.findMany({ where: { stage: "Lead", disqualifiedAt: null }, select: leadSelect }),
    scoringContext(),
    monthSpend(),
  ]);
  let modelCalls = 0;
  let ruleSkips = 0;
  for (const lead of leads) {
    const rule = ruleBreach(factsOf(lead).facts, context.rules);
    const decision = decideLeadScore({ badExampleCount: context.badCount, rule });
    if (decision === "ask-model") modelCalls += 1;
    else if (rule) ruleSkips += 1;
  }
  const estimate = rescoreEstimate(modelCalls);
  const blocked =
    modelCalls > 0 && !anthropicApiKey()
      ? "AI key missing"
      : estimate.high === null
        ? null
        : spendBlock(spend.spent, spend.limit, estimate.high);
  return {
    leads: leads.length,
    badExamples: context.badCount,
    ruleSkips,
    modelCalls: estimate.modelCalls,
    low: estimate.low,
    high: estimate.high,
    blocked,
    note: rescoreNote({ leads: leads.length, modelCalls, badExamples: context.badCount, ruleSkips }),
  };
}

export async function rescoreExistingLeads(): Promise<{ scored: number; failed: number; modelCalls: number; cost: number | null }> {
  const [leads, context] = await Promise.all([
    db.record.findMany({ where: { stage: "Lead", disqualifiedAt: null }, select: leadSelect }),
    scoringContext(),
  ]);
  let scored = 0;
  let failed = 0;
  let modelCalls = 0;
  let cost = 0;
  let costKnown = true;
  for (const lead of leads) {
    try {
      const outcome = await computeScore(context, factsOf(lead));
      await db.record.update({ where: { id: lead.id }, data: stored(outcome.result) });
      scored += 1;
      if (outcome.result.usedModel) {
        modelCalls += 1;
        if (outcome.cost === null) costKnown = false;
        else cost += outcome.cost;
      }
    } catch {
      failed += 1;
    }
  }
  if (modelCalls > 0) {
    const priced = pricedRun("Rescore", costKnown ? cost : null);
    await recordAiRun({ kind: "lead-quality", items: modelCalls, costUsd: priced.costUsd, note: priced.note });
  }
  return { scored, failed, modelCalls, cost: costKnown ? cost : null };
}

async function scoringContext(): Promise<ScoreContext> {
  const [rules, goodRows, badRows, badCount, examples] = await Promise.all([
    loadLeadRules(),
    db.leadFeedback.findMany({
      where: { verdict: "good" },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { verdict: true, reasons: true, snapshot: true },
    }),
    db.leadFeedback.findMany({
      where: { verdict: "bad" },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { verdict: true, reasons: true, snapshot: true },
    }),
    db.leadFeedback.count({ where: { verdict: "bad" } }),
    leadExampleRows(),
  ]);
  return {
    rules,
    likes: likeLines(examples),
    good: goodRows.map(exampleFrom).filter((row): row is ScoreExample => row !== null),
    bad: badRows.map(exampleFrom).filter((row): row is ScoreExample => row !== null),
    badCount,
  };
}

function pricedRun(note: string, cost: number | null): { costUsd: number; note: string } {
  if (cost === null) return { costUsd: 0, note: `${note}. Cost unknown.` };
  return { costUsd: cost, note };
}

async function computeScore(
  context: ScoreContext,
  input: { facts: LeadFacts; lead: ScoreLeadFacts },
): Promise<{ result: LeadScoreResult; cost: number | null }> {
  const rule = ruleBreach(input.facts, context.rules);
  const decision = decideLeadScore({ badExampleCount: context.badCount, rule });
  if (decision !== "ask-model") return { result: decision, cost: 0 };
  const asked = await askLeadScore({
    rules: context.rules,
    likes: context.likes,
    good: context.good,
    bad: context.bad,
    lead: input.lead,
  });
  return { result: asked.score, cost: asked.cost };
}

function factsOf(record: {
  pipeline: string;
  role: string | null;
  company: string | null;
  name: string;
  description: string | null;
  remote: string | null;
  hq: string | null;
  remotePolicy: string | null;
  employees: string | null;
  comp: string | null;
  fundingRound: string | null;
  jobText?: string | null;
}): { facts: LeadFacts; lead: ScoreLeadFacts } {
  return {
    facts: {
      pipeline: record.pipeline,
      role: record.role,
      company: record.company,
      description: record.description,
      remote: record.remote,
      hq: record.hq,
      remotePolicy: record.remotePolicy,
      employees: record.employees,
      industry: null,
      comp: record.comp,
      posting: record.jobText ?? null,
    },
    lead: {
      company: record.company || record.name,
      role: record.role || "",
      description: record.description,
      remote: record.remote,
      hq: record.hq,
      employees: record.employees,
      comp: record.comp,
      fundingRound: record.fundingRound,
    },
  };
}

function stored(result: LeadScoreResult) {
  return {
    leadScore: result.score,
    leadVerdict: result.verdict,
    leadReasons: JSON.stringify(result.reasons),
    leadConfidence: result.confidence,
  };
}

function exampleFrom(row: { verdict: string; reasons: string; snapshot: string }): ScoreExample | null {
  let parsed: Record<string, unknown>;
  try {
    const value = JSON.parse(row.snapshot) as unknown;
    if (!value || typeof value !== "object") return null;
    parsed = value as Record<string, unknown>;
  } catch {
    return null;
  }
  return {
    verdict: row.verdict,
    reasons: parseLeadReasons(row.reasons),
    company: text(parsed.company) || "Unknown",
    role: text(parsed.role) || "",
    employees: text(parsed.employees),
    remote: text(parsed.remote),
    fundingRound: text(parsed.fundingRound),
    comp: text(parsed.comp),
  };
}

function readPayload(raw: string): Record<string, string> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
