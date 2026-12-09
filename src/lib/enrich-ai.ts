import Anthropic from "@anthropic-ai/sdk";
import { AI_PRICES, usageFromApi, type ModelUsage } from "@/lib/ai-prices";
import { parseEnrichment, sourceUrl, type EnrichField, type EnrichValues } from "@/lib/enrich";
import { anthropicApiKey, redactSecret } from "@/lib/anthropic-key";
import { plainEnrichError } from "@/lib/sync-error";

const MODEL = process.env.ANTHROPIC_MODEL || AI_PRICES.model;

const SYSTEM = `You research one company for a personal CRM. Use web search. After searching, reply with JSON only, no markdown.
No em dashes. description is one short line. fundingDate is YYYY-MM-DD or empty. Leave openRoles and openRolesUrl empty. Use empty strings when you cannot find a fact. Every non-empty field needs a sources URL from a page you opened.`;

export async function researchCompany(company: string, knownWebsite: string | null): Promise<{
  values: Partial<EnrichValues>;
  sources: Partial<Record<EnrichField, string>>;
  usage: ModelUsage;
}> {
  const apiKey = anthropicApiKey();
  if (!apiKey) throw new Error("AI key missing");
  try {
    const client = new Anthropic({ apiKey });
    const response = (await client.messages.create({
      model: MODEL,
      max_tokens: 1500,
      system: SYSTEM,
      messages: [{ role: "user", content: prompt(company, knownWebsite) }],
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 5 }],
    } as Anthropic.MessageCreateParamsNonStreaming)) as Anthropic.Message;
    const read = readResearch(response.content);
    const parsed = parseEnrichment(read.text);
    return { values: parsed.values, sources: withFallback(parsed.values, parsed.sources, read.citations), usage: usageFromApi(response.usage) };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error(`enrich research: ${redactSecret(detail).slice(0, 300)}`);
    throw new Error(plainEnrichError(error));
  }
}

function prompt(company: string, knownWebsite: string | null): string {
  return [
    `Company: ${company}`,
    knownWebsite ? `Known website: ${knownWebsite}` : "Website: unknown",
    "Find the company website, LinkedIn company URL, what they do, HQ, employee count, latest funding round, amount, and date, lead investors, and remote policy. Leave open roles empty.",
    `JSON: {"website":"","companyLinkedin":"","description":"","hq":"","employees":"","fundingRound":"","fundingAmount":"","fundingDate":"","investors":"","remotePolicy":"","openRoles":"","openRolesUrl":"","sources":{"website":""}}`,
  ].join("\n");
}

function withFallback(
  values: Partial<EnrichValues>,
  sources: Partial<Record<EnrichField, string>>,
  citations: string[],
): Partial<Record<EnrichField, string>> {
  const next = { ...sources };
  const fallback = citations.map((url) => sourceUrl(url)).find((url): url is string => Boolean(url));
  if (!fallback) return next;
  for (const field of Object.keys(values) as EnrichField[]) {
    if (values[field] && !next[field]) next[field] = fallback;
  }
  return next;
}

function readResearch(content: unknown): { text: string; citations: string[] } {
  if (!Array.isArray(content)) return { text: "", citations: [] };
  const texts: string[] = [];
  const citations: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const item = block as { type?: string; text?: string; citations?: { url?: string }[] };
    if (item.type === "text" && item.text) texts.push(item.text);
    for (const citation of item.citations ?? []) {
      if (typeof citation?.url === "string") citations.push(citation.url);
    }
  }
  return { text: texts.at(-1) ?? "", citations };
}
