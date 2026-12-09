import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_LEAD_RULES } from "./lead-rules";
import {
  decideLeadScore,
  formatScoreCost,
  modelRate,
  scoringCost,
  leadQualityReport,
  leadScorePrompt,
  parseLeadScore,
  rescoreEstimate,
  rescoreNote,
  scoringModel,
  sortQueueByScore,
} from "./lead-score";

test("fewer than 10 bad examples stays unsure and low confidence", () => {
  const score = decideLeadScore({ badExampleCount: 9, rule: null });
  assert.notEqual(score, "ask-model");
  if (score === "ask-model") return;
  assert.equal(score.verdict, "unsure");
  assert.equal(score.confidence, "low");
  assert.equal(score.score, null);
  assert.equal(score.usedModel, false);
});

test("a hard rule is a bad score without the model", () => {
  const score = decideLeadScore({ badExampleCount: 2, rule: "Rule: crypto" });
  assert.notEqual(score, "ask-model");
  if (score === "ask-model") return;
  assert.equal(score.verdict, "bad");
  assert.equal(score.score, 10);
  assert.equal(score.confidence, "high");
  assert.equal(score.usedModel, false);
  assert.equal(score.reasons[0], "Rule: crypto");
});

test("ten bad examples ask the model when no rule is broken", () => {
  assert.equal(decideLeadScore({ badExampleCount: 10, rule: null }), "ask-model");
});

test("a model score needs a number, a verdict, and two reasons", () => {
  const parsed = parseLeadScore('{"score":72,"verdict":"good","reasons":["Senior remote PM","Series B"]}');
  assert.deepEqual(parsed, { score: 72, verdict: "good", reasons: ["Senior remote PM", "Series B"] });
  assert.equal(parseLeadScore('{"score":72,"verdict":"good","reasons":["Only one"]}'), null);
  assert.equal(parseLeadScore('{"score":140,"verdict":"good","reasons":["A","B"]}'), null);
  const cleaned = parseLeadScore('{"score":40,"verdict":"bad","reasons":["Too junior — onsite","Comp"]}');
  assert.equal(cleaned?.reasons[0].includes("—"), false);
});

test("the scoring model comes from the env var", () => {
  assert.equal(scoringModel(""), "claude-haiku-5-5");
  assert.equal(scoringModel("claude-haiku-4-5"), "claude-haiku-4-5");
  assert.equal(scoringModel("  claude-haiku-custom  "), "claude-haiku-custom");
});

test("cost rates follow the model name", () => {
  assert.deepEqual(modelRate("claude-haiku-5-5"), { inputPerMillion: 0.1, outputPerMillion: 0.5 });
  assert.deepEqual(modelRate("claude-haiku-5-5", 100_001), { inputPerMillion: 0.5, outputPerMillion: 2.5 });
  assert.deepEqual(modelRate("claude-sonnet-5-5"), { inputPerMillion: 2, outputPerMillion: 10 });
  assert.deepEqual(modelRate("claude-sonnet-5"), { inputPerMillion: 2, outputPerMillion: 10 });
  assert.equal(modelRate("claude-unknown"), null);
  const haiku = rescoreEstimate(10, "claude-haiku-5-5");
  const sonnet = rescoreEstimate(10, "claude-sonnet-5-5");
  assert.ok(haiku.low !== null && sonnet.low !== null && sonnet.low > haiku.low);
  assert.deepEqual(rescoreEstimate(4, "claude-unknown"), { modelCalls: 4, low: null, high: null });
  assert.equal(formatScoreCost(null), "cost unknown");
  assert.equal(scoringCost({ inputTokens: 10_000, outputTokens: 0 }, "claude-haiku-5-5"), 0.001);
  assert.equal(scoringCost({ inputTokens: 200_000, outputTokens: 0 }, "claude-haiku-5-5"), 0.1);
  assert.equal(scoringCost({ inputTokens: 100, outputTokens: 20 }, "claude-unknown"), null);
});

test("the prompt carries rules, likes, and examples", () => {
  const prompt = leadScorePrompt({
    rules: DEFAULT_LEAD_RULES,
    likes: ["Series A: 2 of 3 good"],
    good: [{ verdict: "good", reasons: ["Got a real conversation"], company: "Acme", role: "Senior PM", employees: "80", remote: "yes", fundingRound: "Series A", comp: null }],
    bad: [{ verdict: "bad", reasons: ["Too junior"], company: "Example Co", role: "Associate", employees: "10", remote: "no", fundingRound: null, comp: null }],
    lead: { company: "Northwind", role: "Staff PM", description: "Product team", remote: "yes", hq: "Montreal", employees: "120", comp: null, fundingRound: "Series B" },
  });
  assert.match(prompt, /Senior/);
  assert.match(prompt, /Series A: 2 of 3 good/);
  assert.match(prompt, /Acme/);
  assert.match(prompt, /Example Co/);
  assert.equal(prompt.includes("—"), false);
});

test("a rescore with few bad examples does not call the model", () => {
  const note = rescoreNote({ leads: 12, modelCalls: 0, badExamples: 0, ruleSkips: 2 });
  assert.match(note, /low confidence/);
  assert.match(note, /does not call the model/);
  assert.match(note, /2 break a rule/);
});

test("a rescore estimate is zero when the model is not called", () => {
  assert.deepEqual(rescoreEstimate(0, "claude-haiku-5-5"), { modelCalls: 0, low: 0, high: 0 });
  const quote = rescoreEstimate(10, "claude-haiku-5-5");
  assert.equal(quote.modelCalls, 10);
  assert.equal(quote.low !== null && quote.high !== null && quote.low > 0 && quote.high > quote.low, true);
  assert.equal(formatScoreCost(0), "$0.00");
  assert.equal(formatScoreCost(0.002), "< $0.01");
});

test("accuracy ignores unsure guesses and counts agreements", () => {
  const now = new Date("2026-12-03T12:00:00.000Z");
  const report = leadQualityReport(
    [
      { verdict: "good", source: "manual", agentGuess: "good", createdAt: "2026-12-01T00:00:00.000Z" },
      { verdict: "bad", source: "manual", agentGuess: "good", createdAt: "2026-12-02T00:00:00.000Z" },
      { verdict: "good", source: "gmail", agentGuess: "unsure", createdAt: "2026-12-02T00:00:00.000Z" },
      { verdict: "bad", source: "gmail", agentGuess: "bad", createdAt: "2026-08-01T00:00:00.000Z" },
    ],
    now,
  );
  assert.deepEqual(report.sources.find((row) => row.source === "manual"), { source: "manual", good: 1, total: 2, percent: 50 });
  assert.deepEqual(report.last30, { hit: 1, total: 2, percent: 50 });
  assert.deepEqual(report.last90, { hit: 1, total: 2, percent: 50 });
});

test("new lead suggestions sort by score and other queue items stay after them", () => {
  const sorted = sortQueueByScore([
    { kind: "log_touch", leadScore: null, id: "touch" },
    { kind: "new_lead", leadScore: null, id: "unsure" },
    { kind: "new_lead", leadScore: 80, id: "high" },
    { kind: "move_card", leadScore: null, id: "move" },
    { kind: "new_lead", leadScore: 20, id: "low" },
  ]);
  assert.deepEqual(sorted.map((item) => item.id), ["high", "low", "unsure", "touch", "move"]);
});
