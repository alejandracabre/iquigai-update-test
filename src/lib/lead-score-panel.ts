// Lead score details shown under the card name and in the lead score panel.
import { formatDisplayDate } from "@/lib/dates";
import { isMoveTouch } from "@/lib/pipeline-move";

export type LeadAnswer = { question: string; answer: string; at: string };

export type LeadPanel = {
  score: number | null;
  verdict: string | null;
  reasons: string[];
  confidence: string | null;
  scoredAt: string | null;
  scoredBy: string | null;
  scorePipeline: string | null;
  questions: string[];
  answers: LeadAnswer[];
  canUndo: boolean;
};

// What Undo in the panel puts back.
export type LeadSnapshot = {
  score: number | null;
  verdict: string | null;
  reasons: string[];
  confidence: string | null;
  scoredAt: string | null;
  scoredBy: string | null;
  scorePipeline: string | null;
  questions: string[];
};

export const MAX_IMPROVE_QUESTIONS = 3;
export const ANSWER_CHOICES = ["Yes", "No", "Not sure"] as const;

export function readList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && item.trim() !== "").map((item) => item.trim()) : [];
  } catch {
    return [];
  }
}

export function readAnswers(raw: string | null | undefined): LeadAnswer[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      const question = typeof row.question === "string" ? row.question.trim() : "";
      const answer = typeof row.answer === "string" ? row.answer.trim() : "";
      if (!question || !answer) return [];
      return [{ question, answer, at: typeof row.at === "string" ? row.at : "" }];
    });
  } catch {
    return [];
  }
}

export function readSnapshot(raw: string | null | undefined): LeadSnapshot | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<LeadSnapshot> | null;
    if (!value || typeof value !== "object") return null;
    return {
      score: typeof value.score === "number" ? value.score : null,
      verdict: typeof value.verdict === "string" ? value.verdict : null,
      reasons: Array.isArray(value.reasons) ? value.reasons.filter((item): item is string => typeof item === "string") : [],
      confidence: typeof value.confidence === "string" ? value.confidence : null,
      scoredAt: typeof value.scoredAt === "string" ? value.scoredAt : null,
      scoredBy: typeof value.scoredBy === "string" ? value.scoredBy : null,
      scorePipeline: typeof value.scorePipeline === "string" ? value.scorePipeline : null,
      questions: Array.isArray(value.questions) ? value.questions.filter((item): item is string => typeof item === "string") : [],
    };
  } catch {
    return null;
  }
}

// "good" or "bad" when the verdict says so, else a word from the number.
export function leadWord(score: number | null, verdict: string | null): string | null {
  if (verdict === "good" || verdict === "bad") return verdict;
  if (score == null) return null;
  return score >= 50 ? "good" : "bad";
}

export function leadHeadline(score: number | null, verdict: string | null): string {
  if (score == null) return "Lead score · not scored";
  const word = leadWord(score, verdict);
  return word ? `Lead score ${score} · ${word}` : `Lead score ${score}`;
}

// Who scored it and when: "scored earlier", "scored by the app · Dec 8",
// "set by you · Dec 8", "scored by Claude · Dec 8".
export function scoredByLabel(by: string | null, at: string | null): string {
  const when = at ? ` · ${formatDisplayDate(new Date(at))}` : "";
  if (!by || by === "earlier") return "scored earlier";
  if (by === "app") return `scored by the app${when}`;
  if (by === "you") return `set by you${when}`;
  return `scored by ${by}${when}`;
}

// "(from Fractional PM)" when the score was given in the other pipeline.
export function pipelineNote(scorePipeline: string | null, current: string, labels: { job: string; fractional: string }): string | null {
  if (!scorePipeline || scorePipeline === current) return null;
  const name = scorePipeline === "fractional" ? labels.fractional : scorePipeline === "job" ? labels.job : null;
  return name ? `(from ${name})` : null;
}

// Every lead score change is a touch. It starts with "Lead score" so it is a
// log line, not contact: it never counts toward follow-ups.
export function leadTouchSummary(before: number | null, after: number | null, by: string): string {
  const from = before == null ? "not scored" : String(before);
  const to = after == null ? "not scored" : String(after);
  return `Lead score ${from} to ${to}, ${by}`;
}

export function isLeadScoreTouch(summary: string): boolean {
  return summary.startsWith("Lead score ");
}

// Touches that are a log, not contact with anyone.
export function isLogTouch(summary: string): boolean {
  return isMoveTouch(summary) || isLeadScoreTouch(summary);
}

// Answers become facts the scoring prompt can read.
export function answerFacts(answers: LeadAnswer[]): string[] {
  return answers.map((item) => `${item.question} ${item.answer}`);
}

export type ImproveStep =
  | { kind: "question"; question: string }
  | { kind: "result"; score: number; verdict: "good" | "bad"; reasons: string[]; openQuestions: string[] };

export function improvePrompt(input: {
  card: string[];
  current: { score: number | null; verdict: string | null; reasons: string[] };
  openQuestions: string[];
  answers: LeadAnswer[];
  preferences: string[];
}): string {
  const asked = input.answers.length;
  const left = Math.max(0, MAX_IMPROVE_QUESTIONS - asked);
  const lines = [
    "Improve the lead score of one card. Use only the facts below. Do not invent facts.",
    "",
    "Card:",
    ...input.card.map((line) => `- ${line}`),
    "",
    input.preferences.length ? "What I look for:" : "",
    ...input.preferences.map((line) => `- ${line}`),
    "",
    `Current score: ${input.current.score ?? "not scored"}${input.current.verdict ? `, ${input.current.verdict}` : ""}.`,
    ...input.current.reasons.map((line) => `- ${line}`),
    input.openQuestions.length ? "Open questions:" : "",
    ...input.openQuestions.map((line) => `- ${line}`),
    input.answers.length ? "My answers:" : "",
    ...input.answers.map((item) => `- ${item.question} ${item.answer}`),
    "",
    left > 0
      ? `If one fact I can answer would change the score, ask ONE short question I can answer with yes, no, or a few words. Never repeat a question I already answered. Reply {"question": "..."}. You can ask ${left} more at most. Otherwise give the score.`
      : "Do not ask more questions. Give the score now.",
    'To give the score reply {"score": 0 to 100, "verdict": "good" or "bad", "reasons": ["short reason", ...], "open_questions": ["what is still unknown", ...]}.',
    "Reply with JSON only. No em dashes.",
  ];
  return lines.filter((line, index, all) => line !== "" || all[index - 1] !== "").join("\n").trim();
}

function plain(text: string): string {
  return text.replace(/\s*[\u2014\u2013]\s*/g, ", ").replace(/\s+/g, " ").trim();
}

function textList(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "").map(plain).slice(0, max);
}

// The model's reply as a question or a result. A question after the last
// allowed one is not accepted.
// A question counts as asked when the words match, ignoring case and punctuation.
function sameQuestion(a: string, b: string): boolean {
  const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return key(a) === key(b);
}

// answered is how many questions were answered, or the list of them, so a
// repeated question is not asked again.
export function parseImproveReply(raw: string, answered: number | string[]): ImproveStep | null {
  const asked = typeof answered === "number" ? [] : answered;
  const count = typeof answered === "number" ? answered : answered.length;
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(match[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof value.score === "number" && Number.isFinite(value.score)) {
    const score = Math.max(0, Math.min(100, Math.round(value.score)));
    const verdict = value.verdict === "bad" ? "bad" : value.verdict === "good" ? "good" : score >= 50 ? "good" : "bad";
    return { kind: "result", score, verdict, reasons: textList(value.reasons, 6), openQuestions: textList(value.open_questions, 5) };
  }
  if (typeof value.question === "string" && value.question.trim() && count < MAX_IMPROVE_QUESTIONS) {
    const question = plain(value.question);
    if (asked.some((before) => sameQuestion(before, question))) return null;
    return { kind: "question", question };
  }
  return null;
}

// The prompt for an AI tool when the app has no AI key. Nothing is saved
// until you say so.
export function leadImproveHandoff(card: { id: string; name: string }): string {
  return `Improve the lead score of card ${card.name.trim() || "this card"} (record_id ${card.id}). Read get_record and get_lead_preferences. Ask me 1 to 3 short questions, one at a time, that I can answer with yes, no, or a few words. Then show me the new score next to the old one. Only after I say save, call set_lead_score with the score, verdict, reasons, open_questions, and my answers. Do not invent facts.`;
}
