import Anthropic from "@anthropic-ai/sdk";
import { anthropicApiKey } from "@/lib/anthropic-key";
import { AI_PRICES, usageFromApi, type ModelUsage } from "@/lib/ai-prices";
import { parseMatchScore, type MatchScore } from "@/lib/match";

const MODEL = process.env.ANTHROPIC_MODEL || AI_PRICES.model;

export async function scoreRole(input: { cv: string; job: string; company: string; role: string | null }): Promise<{ score: MatchScore; usage: ModelUsage }> {
  const apiKey = anthropicApiKey();
  if (!apiKey) throw new Error("AI key missing");
  const client = new Anthropic({ apiKey });
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 800,
    system:
      "You compare a master CV with one job description. Reply with JSON only, no markdown. Score 0 to 100 from overlap that is actually in the CV. Never invent experience, titles, dates, or skills. Give exactly 3 short reasons and the requirements still missing. No em dashes.",
    messages: [
      {
        role: "user",
        content: [
          `Company: ${input.company}`,
          input.role ? `Role: ${input.role}` : "",
          `CV:\n${input.cv.slice(0, 12000)}`,
          `Job:\n${input.job.slice(0, 8000)}`,
          `JSON: {"score":0,"reasons":["","",""],"missing":[""]}`,
        ]
          .filter(Boolean)
          .join("\n\n"),
      },
    ],
  });
  const raw = response.content.map((block) => (block.type === "text" ? block.text : "")).join("\n");
  const score = parseMatchScore(raw);
  if (!score) throw new Error("The match score did not come back in a usable form. Try again.");
  return { score, usage: usageFromApi(response.usage) };
}
