import assert from "node:assert/strict";
import test from "node:test";
import { improveStep } from "./lead-score-improve";
import {
  improvePrompt,
  isLogTouch,
  leadHeadline,
  leadImproveHandoff,
  leadTouchSummary,
  parseImproveReply,
  pipelineNote,
  readAnswers,
  readSnapshot,
  scoredByLabel,
} from "./lead-score-panel";

const labels = { job: "Job search", fractional: "Fractional PM" };

test("the line under the card name", () => {
  assert.equal(leadHeadline(65, "good"), "Lead score 65 · good");
  assert.equal(leadHeadline(30, null), "Lead score 30 · bad");
  assert.equal(leadHeadline(null, null), "Lead score · not scored");
});

test("who scored it, when, and in which pipeline", () => {
  assert.equal(scoredByLabel("earlier", null), "scored earlier");
  assert.equal(scoredByLabel(null, null), "scored earlier");
  assert.equal(scoredByLabel("app", "2026-12-08T17:00:00.000Z"), "scored by the app · Dec 8");
  assert.equal(scoredByLabel("you", "2026-12-08T17:00:00.000Z"), "set by you · Dec 8");
  assert.equal(scoredByLabel("Claude", "2026-12-08T17:00:00.000Z"), "scored by Claude · Dec 8");
  assert.equal(pipelineNote("fractional", "job", labels), "(from Fractional PM)");
  assert.equal(pipelineNote("job", "job", labels), null);
  assert.equal(pipelineNote(null, "job", labels), null);
});

test("a lead score change is a log touch, never contact", () => {
  const summary = leadTouchSummary(40, 65, "set by you");
  assert.equal(summary, "Lead score 40 to 65, set by you");
  assert.equal(isLogTouch(summary), true);
  assert.equal(isLogTouch("Moved from Job search to Fractional PM"), true);
  assert.equal(isLogTouch("Sent a follow-up"), false);
});

test("open questions and answers read back as saved", () => {
  assert.deepEqual(readAnswers(JSON.stringify([{ question: "Remote?", answer: "Yes", at: "x" }, { question: "", answer: "No" }])), [{ question: "Remote?", answer: "Yes", at: "x" }]);
  assert.deepEqual(readAnswers("not json"), []);
  const snap = readSnapshot(JSON.stringify({ score: 40, verdict: "bad", reasons: ["r"], confidence: "low", scoredAt: null, scoredBy: "earlier", scorePipeline: null, questions: ["q"] }));
  assert.equal(snap?.score, 40);
  assert.equal(snap?.scoredBy, "earlier");
  assert.deepEqual(snap?.questions, ["q"]);
  assert.equal(readSnapshot(null), null);
});

test("the model reply is one question or a result, at most 3 questions", () => {
  assert.deepEqual(parseImproveReply('{"question": "Is the role remote \u2014 or hybrid?"}', 0), { kind: "question", question: "Is the role remote, or hybrid?" });
  assert.equal(parseImproveReply('{"question": "One more?"}', 3), null);
  const result = parseImproveReply('Here: {"score": 72.4, "verdict": "good", "reasons": ["Remote", "Series B"], "open_questions": ["Budget?"]}', 2);
  assert.deepEqual(result, { kind: "result", score: 72, verdict: "good", reasons: ["Remote", "Series B"], openQuestions: ["Budget?"] });
  assert.equal(parseImproveReply("no json", 0), null);
});

test("improve asks one question at a time with a fake model, then gives a result", async () => {
  const prompts: string[] = [];
  const replies = ['{"question": "Is it fully remote?"}', '{"score": 80, "verdict": "good", "reasons": ["Fully remote"], "open_questions": []}'];
  const ask = async (prompt: string) => {
    prompts.push(prompt);
    return { text: replies.shift() ?? "", cost: 0.001 };
  };
  const base = { card: ["Company: Acme"], preferences: ["Remote first"], current: { score: 55, verdict: "good", reasons: ["Unclear remote"] }, openQuestions: ["Remote?"] };
  const first = await improveStep({ ...base, answers: [] }, ask);
  assert.deepEqual(first.step, { kind: "question", question: "Is it fully remote?" });
  const second = await improveStep({ ...base, answers: [{ question: "Is it fully remote?", answer: "Yes", at: "" }] }, ask);
  assert.equal(second.step.kind, "result");
  assert.match(prompts[1] ?? "", /Is it fully remote\? Yes/);
  assert.match(prompts[1] ?? "", /You can ask 2 more at most/);
});

test("after 3 answers the prompt says to stop asking, and an unusable reply is retried once", async () => {
  const answers = [1, 2, 3].map((n) => ({ question: `Q${n}?`, answer: "Yes", at: "" }));
  const prompt = improvePrompt({ card: [], preferences: [], current: { score: null, verdict: null, reasons: [] }, openQuestions: [], answers });
  assert.match(prompt, /Do not ask more questions/);
  const replies = ['{"question": "Q4?"}', '{"score": 20, "verdict": "bad", "reasons": ["Onsite"]}'];
  const out = await improveStep({ card: [], preferences: [], current: { score: 50, verdict: null, reasons: [] }, openQuestions: [], answers }, async () => ({ text: replies.shift() ?? "", cost: 0.002 }));
  assert.equal(out.step.kind, "result");
  assert.equal(out.cost, 0.004);
});

test("two unusable replies give a clear error and log what came back", async () => {
  const original = console.error;
  const logged: unknown[][] = [];
  console.error = (...args: unknown[]) => logged.push(args);
  try {
    const answers = [1, 2, 3].map((n) => ({ question: `Q${n}?`, answer: "Yes", at: "" }));
    await assert.rejects(
      improveStep({ card: [], preferences: [], current: { score: 50, verdict: null, reasons: [] }, openQuestions: [], answers }, async () => ({ text: '{"score": 70, "reasons": ["cut off', cost: 0.001 })),
      /did not come back in a usable form/,
    );
    assert.equal(logged.length, 1);
    assert.match(String(logged[0][1]), /cut off/);
  } finally {
    console.error = original;
  }
});

test("a question that was already answered is not asked again", async () => {
  const answers = [{ question: "Are you based in Canada or the US?", answer: "Yes", at: "" }];
  assert.equal(parseImproveReply('{"question": "are you based in Canada, or the US"}', ["Are you based in Canada or the US?"]), null);
  const replies = ['{"question": "Are you based in Canada or the US?"}', '{"score": 70, "verdict": "good", "reasons": ["Remote in Canada"]}'];
  const prompts: string[] = [];
  const out = await improveStep({ card: [], preferences: [], current: { score: 50, verdict: null, reasons: [] }, openQuestions: [], answers }, async (prompt) => {
    prompts.push(prompt);
    return { text: replies.shift() ?? "", cost: 0.001 };
  });
  assert.equal(out.step.kind, "result");
  assert.match(prompts[0], /Never repeat a question I already answered/);
  assert.match(prompts[1], /Give the score now/);
});

test("the no-key improve prompt asks first and saves only after you say save", () => {
  const prompt = leadImproveHandoff({ id: "rec1", name: "Acme" });
  assert.match(prompt, /record_id rec1/);
  assert.match(prompt, /one at a time/);
  assert.match(prompt, /Only after I say save, call set_lead_score/);
  assert.doesNotMatch(prompt, /\u2014/);
});
