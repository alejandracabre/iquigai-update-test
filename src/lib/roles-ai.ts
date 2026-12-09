import Anthropic from "@anthropic-ai/sdk";
import { anthropicApiKey } from "@/lib/anthropic-key";
import { AI_PRICES, usageFromApi, type ModelUsage } from "@/lib/ai-prices";
import { htmlToText, posting, type PmPosting } from "@/lib/job-boards";

const MODEL = process.env.ANTHROPIC_MODEL || AI_PRICES.model;

export async function titlesFromCareersPage(html: string, pageUrl: string): Promise<{ roles: PmPosting[]; usage: ModelUsage }> {
  const apiKey = anthropicApiKey();
  if (!apiKey) throw new Error("AI key missing");
  const text = htmlToText(html).slice(0, 12000);
  const client = new Anthropic({ apiKey });
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1200,
    system:
      "You read one careers page. Reply with JSON only, no markdown. List only jobs that are written in the page. Copy each URL from the page. If a job has no URL, use the page URL. No em dashes. If there are no jobs, return an empty array.",
    messages: [
      {
        role: "user",
        content: `Page: ${pageUrl}\n\n${text}\n\nJSON: [{"title":"","url":"","location":""}]`,
      },
    ],
  });
  const raw = response.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("\n");
  return { roles: keepOnPage(raw, html, pageUrl), usage: usageFromApi(response.usage) };
}

function keepOnPage(raw: string, html: string, pageUrl: string): PmPosting[] {
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end < start) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const haystack = `${html}\n${pageUrl}`;
  const roles: PmPosting[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const row = item as { title?: unknown; url?: unknown; location?: unknown };
    const url = typeof row.url === "string" ? row.url : pageUrl;
    if (!haystack.includes(url) && url !== pageUrl) continue;
    const role = posting(String(row.title ?? ""), url, typeof row.location === "string" ? row.location : null, null);
    if (role) roles.push(role);
  }
  return roles;
}
