import Anthropic from "@anthropic-ai/sdk";
import { anthropicApiKey } from "@/lib/anthropic-key";
import { leadScorePrompt, parseLeadScore, scoringCost, scoringModel, type LeadScoreResult, type ScoreExample, type ScoreLeadFacts, leadScoreFromModel } from "@/lib/lead-score";
import type { LeadRules } from "@/lib/lead-rules";

export async function askLeadScore(input: {
  rules: LeadRules;
  likes: string[];
  good: ScoreExample[];
  bad: ScoreExample[];
  lead: ScoreLeadFacts;
}): Promise<{ score: LeadScoreResult; cost: number | null }> {
  const apiKey = anthropicApiKey();
  if (!apiKey) throw new Error("AI key missing");
  const client = new Anthropic({ apiKey });
  const response = await client.messages.create({
    model: scoringModel(),
    max_tokens: 200,
    system: "You score one lead. Reply with JSON only. No em dashes.",
    messages: [{ role: "user", content: leadScorePrompt(input) }],
  });
  const raw = response.content.map((block) => (block.type === "text" ? block.text : "")).join("\n");
  const parsed = parseLeadScore(raw);
  if (!parsed) throw new Error("The lead score did not come back in a usable form.");
  const usage = response.usage;
  return {
    score: leadScoreFromModel(parsed),
    cost: scoringCost({ inputTokens: usage?.input_tokens ?? 0, outputTokens: usage?.output_tokens ?? 0 }),
  };
}
