import assert from "node:assert/strict";
import test from "node:test";
import { AI_GUESSES, AI_PRICES, costFromUsage, estimateRange, quoteFromSpend, spendBlock } from "./ai-prices";

test("token and web search prices add up", () => {
  const cost = costFromUsage({
    inputTokens: 1_000_000,
    outputTokens: 1_000_000,
    cacheReadTokens: 1_000_000,
    cacheWriteTokens: 1_000_000,
    webSearches: 1,
  });
  assert.equal(cost, AI_PRICES.inputPerMillion + AI_PRICES.outputPerMillion + AI_PRICES.cacheReadPerMillion + AI_PRICES.cacheWritePerMillion + AI_PRICES.webSearch);
});

test("a company estimate is web searches plus tokens", () => {
  const range = estimateRange("enrich", 12);
  const guess = AI_GUESSES.enrich;
  const low =
    12 *
    (guess.searches[0] * AI_PRICES.webSearch +
      (guess.inputTokens[0] * AI_PRICES.inputPerMillion) / 1_000_000 +
      (guess.outputTokens[0] * AI_PRICES.outputPerMillion) / 1_000_000);
  const high =
    12 *
    (guess.searches[1] * AI_PRICES.webSearch +
      (guess.inputTokens[1] * AI_PRICES.inputPerMillion) / 1_000_000 +
      (guess.outputTokens[1] * AI_PRICES.outputPerMillion) / 1_000_000);
  assert.equal(range.low, low);
  assert.equal(range.high, high);
  assert.equal(range.unit, "companies");
  assert.ok(range.low >= 0.3 && range.low <= 0.4);
  assert.ok(range.high >= 0.7 && range.high <= 0.9);
});

test("a run over the monthly limit is blocked", () => {
  const quote = quoteFromSpend("enrich", 12, 9.5, 10);
  assert.match(quote.blocked ?? "", /monthly limit/);
  assert.equal(spendBlock(1, 10, estimateRange("enrich", 1).high), null);
  assert.equal(spendBlock(0, 10, 0), null);
});
