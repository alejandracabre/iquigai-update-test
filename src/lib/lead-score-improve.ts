// One step of "Improve this score": the model asks one question or gives a
// new score. Nothing is saved here. The model call is passed in, so tests
// can use a fake one.
import { improvePrompt, parseImproveReply, type ImproveStep } from "@/lib/lead-score-panel";

export type AskModel = (prompt: string) => Promise<{ text: string; cost: number | null }>;

export async function improveStep(
  input: Parameters<typeof improvePrompt>[0],
  ask: AskModel,
): Promise<{ step: ImproveStep; cost: number | null }> {
  const first = await ask(improvePrompt(input));
  const step = parseImproveReply(first.text, input.answers.map((item) => item.question));
  if (step) return { step, cost: first.cost };
  // One retry that must give the score.
  const again = await ask(`${improvePrompt(input)}\nGive the score now. Do not ask a question.`);
  const retry = parseImproveReply(again.text, 3);
  if (!retry) {
    console.error("Improve lead score: unusable replies", JSON.stringify(first.text.slice(0, 300)), JSON.stringify(again.text.slice(0, 300)));
    throw new Error("The new score did not come back in a usable form. Try again.");
  }
  const cost = first.cost == null || again.cost == null ? null : first.cost + again.cost;
  return { step: retry, cost };
}
