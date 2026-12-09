import { monthSpend, recordAiRun } from "@/lib/ai-spend";
import { anthropicApiKey } from "@/lib/anthropic-key";
import { spendBlock } from "@/lib/ai-prices";
import type { Prisma } from "@/generated/prisma/client";
import { cardView } from "@/lib/company-store";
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
import {
  leadTouchSummary,
  readAnswers,
  readList,
  readSnapshot,
  type LeadAnswer,
  type LeadPanel,
  type LeadSnapshot,
} from "@/lib/lead-score-panel";

type ScoreContext = {
  rules: Awaited<ReturnType<typeof loadLeadRules>>;
  likes: string[];
  good: ScoreExample[];
  bad: ScoreExample[];
  badCount: number;
};

// Company facts (name, what they do, HQ, size, funding, remote policy) live
// on the shared Company. Read them through org and cardView, never from old
// Record columns. "satisfies" keeps unknown keys a type error.
const leadSelect = {
  id: true,
  stage: true,
  pipeline: true,
  name: true,
  role: true,
  remote: true,
  comp: true,
  jobText: true,
  disqualifiedAt: true,
  org: true,
} as const satisfies Prisma.RecordSelect;

export async function scoreNewLead(id: string): Promise<void> {
  const record = await db.record.findUnique({ where: { id }, select: leadSelect }).then((found) => (found ? cardView(found) : null));
  if (!record || record.stage !== "Lead" || record.disqualifiedAt) return;
  const context = await scoringContext();
  const outcome = await computeScore(context, factsOf(record));
  await db.record.update({ where: { id }, data: { ...stored(outcome.result), ...scoredStamp("app", record.pipeline) } });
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
    db.record.findMany({ where: { stage: "Lead", disqualifiedAt: null }, select: leadSelect }).then((rows) => rows.map(cardView)),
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
    db.record.findMany({ where: { stage: "Lead", disqualifiedAt: null }, select: leadSelect }).then((rows) => rows.map(cardView)),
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
      await writeLeadScore(lead.id, { ...outcome.result, questions: [], by: "app" }, { onlyIfChanged: true });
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

// Scores one card now (the Score button in the panel) and saves it.
export async function scoreLeadNow(id: string): Promise<LeadPanel> {
  const record = await db.record.findUnique({ where: { id }, select: leadSelect }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("That card was not found.");
  const outcome = await computeScore(await scoringContext(), factsOf(record));
  if (outcome.result.usedModel) {
    const priced = pricedRun("Lead score", outcome.cost);
    await recordAiRun({ kind: "lead-quality", items: 1, costUsd: priced.costUsd, note: priced.note });
  }
  await writeLeadScore(id, { ...outcome.result, questions: [], by: "app" });
  return loadLeadPanel(id);
}

// The facts and preferences the Improve flow reads.
export async function leadImproveInput(id: string) {
  const [record, examples] = await Promise.all([
    db.record
      .findUnique({
        where: { id },
        select: { ...leadSelect, leadScore: true, leadVerdict: true, leadReasons: true, leadQuestions: true, leadAnswers: true },
      })
      .then((found) => (found ? cardView(found) : null)),
    leadExampleRows(),
  ]);
  if (!record) throw new Error("That card was not found.");
  const facts = factsOf(record).lead;
  const card = [
    `Company: ${facts.company}`,
    facts.role ? `Role: ${facts.role}` : "",
    facts.description ? `What they do: ${facts.description}` : "",
    facts.hq ? `HQ: ${facts.hq}` : "",
    record.remotePolicy ? `Remote policy: ${record.remotePolicy}` : "",
    facts.remote ? `Remote: ${facts.remote}` : "",
    facts.employees ? `Employees: ${facts.employees}` : "",
    facts.fundingRound ? `Funding: ${[facts.fundingRound, record.fundingAmount].filter(Boolean).join(", ")}` : "",
    record.investors ? `Investors: ${record.investors}` : "",
    facts.comp ? `Comp: ${facts.comp}` : "",
    record.jobText?.trim() ? `Job post: ${record.jobText.replace(/\s+/g, " ").trim().slice(0, 1500)}` : "",
  ].filter(Boolean);
  return {
    card,
    preferences: likeLines(examples),
    current: { score: record.leadScore, verdict: record.leadVerdict, reasons: parseLeadReasons(record.leadReasons) },
    openQuestions: readList(record.leadQuestions),
    saved: readAnswers(record.leadAnswers),
  };
}

export async function loadLeadPanel(id: string): Promise<LeadPanel> {
  const record = await db.record.findUnique({ where: { id }, select: leadPanelSelect });
  if (!record) throw new Error("That card was not found.");
  return panelOf(record);
}

const leadPanelSelect = {
  leadScore: true,
  leadVerdict: true,
  leadReasons: true,
  leadConfidence: true,
  leadScoredAt: true,
  leadScoredBy: true,
  leadScorePipeline: true,
  leadQuestions: true,
  leadAnswers: true,
  leadPrevious: true,
} as const;

function panelOf(record: {
  leadScore: number | null;
  leadVerdict: string | null;
  leadReasons: string;
  leadConfidence: string | null;
  leadScoredAt: Date | null;
  leadScoredBy: string | null;
  leadScorePipeline: string | null;
  leadQuestions: string;
  leadAnswers: string;
  leadPrevious: string | null;
}): LeadPanel {
  return {
    score: record.leadScore,
    verdict: record.leadVerdict,
    reasons: parseLeadReasons(record.leadReasons),
    confidence: record.leadConfidence,
    scoredAt: record.leadScoredAt?.toISOString() ?? null,
    scoredBy: record.leadScoredBy,
    scorePipeline: record.leadScorePipeline,
    questions: readList(record.leadQuestions),
    answers: readAnswers(record.leadAnswers),
    canUndo: Boolean(readSnapshot(record.leadPrevious)),
  };
}

// Saves a lead score change from the app or an AI tool. The old score is
// kept for Undo, answers are added as facts, and a touch records the change.
export async function writeLeadScore(
  id: string,
  next: {
    score: number | null;
    verdict: string | null;
    reasons: string[];
    confidence?: string | null;
    questions: string[];
    answers?: LeadAnswer[];
    by: string;
  },
  options: { onlyIfChanged?: boolean } = {},
): Promise<void> {
  const record = await db.record.findUnique({ where: { id }, select: { ...leadPanelSelect, pipeline: true } });
  if (!record) throw new Error("That card was not found.");
  if (options.onlyIfChanged && record.leadScore === next.score && record.leadVerdict === next.verdict) return;
  const previous: LeadSnapshot = {
    score: record.leadScore,
    verdict: record.leadVerdict,
    reasons: parseLeadReasons(record.leadReasons),
    confidence: record.leadConfidence,
    scoredAt: record.leadScoredAt?.toISOString() ?? null,
    scoredBy: record.leadScoredBy,
    scorePipeline: record.leadScorePipeline,
    questions: readList(record.leadQuestions),
  };
  const answers = mergeAnswers(readAnswers(record.leadAnswers), next.answers ?? []);
  const now = new Date();
  await db.$transaction([
    db.record.update({
      where: { id },
      data: {
        leadScore: next.score,
        leadVerdict: next.verdict,
        leadReasons: JSON.stringify(next.reasons),
        leadConfidence: next.confidence ?? "stated",
        leadQuestions: JSON.stringify(next.questions),
        leadAnswers: JSON.stringify(answers),
        // Not scored before and not scored now: keep the old snapshot, so Undo
        // does not show for a change that gave no number.
        leadPrevious: record.leadScore == null && next.score == null ? record.leadPrevious : JSON.stringify(previous),
        ...scoredStamp(next.by, record.pipeline, now),
      },
    }),
    db.touch.create({
      data: { recordId: id, date: now, channel: "other", direction: "out", summary: leadTouchSummary(record.leadScore, next.score, byWords(next.by)) },
    }),
  ]);
}

// Undo in the panel: puts back the score before the last change.
export async function undoLeadScore(id: string): Promise<LeadPanel> {
  const record = await db.record.findUnique({ where: { id }, select: { ...leadPanelSelect, pipeline: true } });
  if (!record) throw new Error("That card was not found.");
  const previous = readSnapshot(record.leadPrevious);
  if (!previous) throw new Error("There is no earlier score to go back to.");
  await db.$transaction([
    db.record.update({
      where: { id },
      data: {
        leadScore: previous.score,
        leadVerdict: previous.verdict,
        leadReasons: JSON.stringify(previous.reasons),
        leadConfidence: previous.confidence,
        leadQuestions: JSON.stringify(previous.questions),
        leadScoredAt: previous.scoredAt ? new Date(previous.scoredAt) : null,
        leadScoredBy: previous.scoredBy,
        leadScorePipeline: previous.scorePipeline,
        leadPrevious: null,
      },
    }),
    db.touch.create({
      data: { recordId: id, date: new Date(), channel: "other", direction: "out", summary: leadTouchSummary(record.leadScore, previous.score, "undone") },
    }),
  ]);
  return loadLeadPanel(id);
}

function mergeAnswers(saved: LeadAnswer[], added: LeadAnswer[]): LeadAnswer[] {
  const out = [...saved];
  for (const item of added) {
    const index = out.findIndex((row) => row.question.toLowerCase() === item.question.toLowerCase());
    if (index >= 0) out[index] = item;
    else out.push(item);
  }
  return out;
}

function scoredStamp(by: string, pipeline: string, at = new Date()) {
  return { leadScoredAt: at, leadScoredBy: by, leadScorePipeline: pipeline };
}

function byWords(by: string): string {
  if (by === "you") return "set by you";
  if (by === "app") return "scored by the app";
  return `scored by ${by}`;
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
