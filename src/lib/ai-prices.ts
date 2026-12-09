// Prices for claude-sonnet-5-5. Edit these when Anthropic changes the rates,
// and when ANTHROPIC_MODEL points at a different model.

export const AI_PRICES = {
  model: "claude-sonnet-5-5",
  inputPerMillion: 2,
  outputPerMillion: 10,
  cacheReadPerMillion: 0.1,
  cacheWritePerMillion: 2.5,
  webSearch: 0.01,
};

export const AI_KINDS = ["enrich", "gmail", "lead-score", "cv", "cover-letter", "roles", "first-touch"] as const;
export type AiKind = (typeof AI_KINDS)[number];

export const AI_KIND_LABELS: Record<AiKind, string> = {
  enrich: "Enrich",
  gmail: "Mail sync",
  "lead-score": "Match",
  cv: "CV",
  "cover-letter": "Cover letter",
  roles: "Job board",
  "first-touch": "First touch",
};

type Guess = {
  singular: string;
  plural: string;
  searches: [number, number];
  inputTokens: [number, number];
  outputTokens: [number, number];
};

export const AI_GUESSES: Record<AiKind, Guess> = {
  enrich: { singular: "company", plural: "companies", searches: [2, 5], inputTokens: [1500, 4000], outputTokens: [400, 800] },
  gmail: { singular: "email", plural: "emails", searches: [0, 0], inputTokens: [800, 1800], outputTokens: [150, 400] },
  "lead-score": { singular: "match", plural: "matches", searches: [0, 0], inputTokens: [1500, 4000], outputTokens: [300, 800] },
  cv: { singular: "CV", plural: "CVs", searches: [0, 0], inputTokens: [4000, 12000], outputTokens: [1500, 4000] },
  "cover-letter": { singular: "letter", plural: "letters", searches: [0, 0], inputTokens: [2000, 6000], outputTokens: [600, 1500] },
  roles: { singular: "careers page", plural: "careers pages", searches: [0, 0], inputTokens: [2000, 8000], outputTokens: [200, 800] },
  "first-touch": { singular: "LinkedIn message", plural: "LinkedIn messages", searches: [0, 0], inputTokens: [400, 900], outputTokens: [80, 150] },
};

export type ModelUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  webSearches: number;
};

export type AiQuote = {
  kind: AiKind;
  count: number;
  unit: string;
  low: number;
  high: number;
  spent: number;
  limit: number;
  explanation: string;
  blocked: string | null;
};

export function emptyUsage(): ModelUsage {
  return { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0 };
}

export function addUsageInto(bucket: ModelUsage, next: ModelUsage) {
  bucket.inputTokens += next.inputTokens;
  bucket.outputTokens += next.outputTokens;
  bucket.cacheReadTokens += next.cacheReadTokens;
  bucket.cacheWriteTokens += next.cacheWriteTokens;
  bucket.webSearches += next.webSearches;
}

export function usageFromApi(usage: {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number } | null;
} | null | undefined): ModelUsage {
  return {
    inputTokens: usage?.input_tokens ?? 0,
    outputTokens: usage?.output_tokens ?? 0,
    cacheReadTokens: usage?.cache_read_input_tokens ?? 0,
    cacheWriteTokens: usage?.cache_creation_input_tokens ?? 0,
    webSearches: usage?.server_tool_use?.web_search_requests ?? 0,
  };
}

export function costFromUsage(usage: ModelUsage): number {
  const prices = AI_PRICES;
  return (
    (usage.inputTokens * prices.inputPerMillion) / 1_000_000 +
    (usage.outputTokens * prices.outputPerMillion) / 1_000_000 +
    (usage.cacheReadTokens * prices.cacheReadPerMillion) / 1_000_000 +
    (usage.cacheWriteTokens * prices.cacheWritePerMillion) / 1_000_000 +
    usage.webSearches * prices.webSearch
  );
}

export function formatUsd(value: number): string {
  const amount = Number.isFinite(value) ? value : 0;
  return `$${amount.toFixed(2)}`;
}

export function isAiKind(value: string): value is AiKind {
  return (AI_KINDS as readonly string[]).includes(value);
}

function unitCost(kind: AiKind, side: "low" | "high"): number {
  const guess = AI_GUESSES[kind];
  const index = side === "low" ? 0 : 1;
  return (
    guess.searches[index] * AI_PRICES.webSearch +
    (guess.inputTokens[index] * AI_PRICES.inputPerMillion) / 1_000_000 +
    (guess.outputTokens[index] * AI_PRICES.outputPerMillion) / 1_000_000
  );
}

export function estimateRange(kind: AiKind, count: number): { kind: AiKind; count: number; unit: string; low: number; high: number } {
  const safe = Math.max(0, Math.floor(count));
  const guess = AI_GUESSES[kind];
  return {
    kind,
    count: safe,
    unit: safe === 1 ? guess.singular : guess.plural,
    low: unitCost(kind, "low") * safe,
    high: unitCost(kind, "high") * safe,
  };
}

export function explainEstimate(kind: AiKind): string {
  const guess = AI_GUESSES[kind];
  const prices = AI_PRICES;
  const search =
    guess.searches[1] > 0
      ? `${guess.searches[0]} to ${guess.searches[1]} web searches at ${formatUsd(prices.webSearch)} each, plus `
      : "";
  return `Each ${guess.singular} is estimated at ${search}${guess.inputTokens[0].toLocaleString("en-US")} to ${guess.inputTokens[1].toLocaleString("en-US")} input tokens at ${formatUsd(prices.inputPerMillion)} per million and ${guess.outputTokens[0].toLocaleString("en-US")} to ${guess.outputTokens[1].toLocaleString("en-US")} output tokens at ${formatUsd(prices.outputPerMillion)} per million. Web searches times ${formatUsd(prices.webSearch)}, plus estimated tokens times the model price.`;
}

export function spendBlock(spent: number, limit: number, high: number): string | null {
  if (!(high > 0)) return null;
  const remaining = Math.max(0, limit - spent);
  if (high <= remaining + 1e-9) return null;
  return `This run could cost up to ${formatUsd(high)}. You have ${formatUsd(remaining)} left of the ${formatUsd(limit)} monthly limit.`;
}

export function quoteFromSpend(kind: AiKind, count: number, spent: number, limit: number): AiQuote {
  const range = estimateRange(kind, count);
  return {
    ...range,
    spent,
    limit,
    explanation: explainEstimate(kind),
    blocked: spendBlock(spent, limit, range.high),
  };
}
