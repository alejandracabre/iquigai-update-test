"use server";

import Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { quoteAiSpend, recordAiRun } from "@/lib/ai-spend";
import { anthropicApiKey } from "@/lib/anthropic-key";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { scoringCost, scoringModel } from "@/lib/lead-score";
import { improveStep } from "@/lib/lead-score-improve";
import type { ImproveStep, LeadAnswer, LeadPanel } from "@/lib/lead-score-panel";
import {
  leadImproveInput,
  loadLeadPanel as readLeadPanel,
  previewLeadRescore as preview,
  rescoreExistingLeads,
  scoreLeadNow as scoreNow,
  undoLeadScore as undoScore,
  writeLeadScore,
} from "@/lib/lead-score-store";

export async function previewLeadRescore() {
  return preview();
}

export async function runLeadRescore() {
  assertLocalWriteAllowed();
  const previewNow = await preview();
  if (previewNow.blocked) throw new Error(previewNow.blocked);
  const result = await rescoreExistingLeads();
  revalidatePath("/");
  revalidatePath("/inbox");
  revalidatePath("/performance");
  revalidatePath("/settings");
  return result;
}

export async function loadLeadPanel(id: string): Promise<LeadPanel> {
  return readLeadPanel(id);
}

export async function scoreLeadNow(id: string): Promise<LeadPanel> {
  assertLocalWriteAllowed();
  const panel = await scoreNow(id);
  revalidatePath("/");
  return panel;
}

// One step of Improve this score. Saves nothing on the card. The model call
// counts in AI spending.
export async function improveLeadScore(id: string, answers: LeadAnswer[]): Promise<ImproveStep> {
  const apiKey = anthropicApiKey();
  if (!apiKey) throw new Error("AI key missing. Use Improve with your AI instead.");
  const quote = await quoteAiSpend("lead-score", 1);
  if (quote.blocked) throw new Error(quote.blocked);
  const input = await leadImproveInput(id);
  const client = new Anthropic({ apiKey });
  const model = scoringModel();
  const { step, cost } = await improveStep(
    { card: input.card, preferences: input.preferences, current: input.current, openQuestions: input.openQuestions, answers: [...input.saved, ...answers] },
    async (prompt) => {
      const response = await client.messages.create({
        model,
        max_tokens: 1000,
        system: "You improve one lead score. Reply with JSON only. No em dashes.",
        messages: [{ role: "user", content: prompt }],
      });
      const text = response.content.map((block) => (block.type === "text" ? block.text : "")).join("\n");
      return { text, cost: scoringCost({ inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 }, model) };
    },
  );
  await recordAiRun({ kind: "lead-quality", items: 1, costUsd: cost ?? 0, note: cost == null ? "Improve lead score. Cost unknown." : "Improve lead score" });
  return step;
}

// Save from the Improve flow (by the app) or Edit (by you).
export async function saveLeadScore(input: {
  id: string;
  score: number;
  verdict: "good" | "bad";
  reasons: string[];
  openQuestions: string[];
  answers: LeadAnswer[];
  by: "app" | "you";
}): Promise<LeadPanel> {
  assertLocalWriteAllowed();
  if (!Number.isInteger(input.score) || input.score < 0 || input.score > 100) throw new Error("The lead score is a whole number from 0 to 100.");
  const current = await readLeadPanel(input.id);
  await writeLeadScore(input.id, {
    score: input.score,
    verdict: input.verdict,
    reasons: input.reasons.map((item) => item.trim()).filter(Boolean),
    confidence: input.by === "you" ? "stated" : "medium",
    // Edit keeps the open questions. Improve replaces them.
    questions: input.by === "you" ? current.questions : input.openQuestions,
    answers: input.answers,
    by: input.by,
  });
  revalidatePath("/");
  return readLeadPanel(input.id);
}

export async function undoLeadScore(id: string): Promise<LeadPanel> {
  assertLocalWriteAllowed();
  const panel = await undoScore(id);
  revalidatePath("/");
  return panel;
}
