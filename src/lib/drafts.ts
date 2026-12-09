export const DRAFT_IDS = ["first_touch", "cv", "cover", "follow_up", "thank_you", "reply", "prep"] as const;
export type DraftId = (typeof DRAFT_IDS)[number];

const INTERVIEW = /\b(interview|screen|panel|final round|take home|intro call)\b/i;

export function draftLayout(nextStep: string | null): { primary: DraftId[]; more: DraftId[] } {
  const name = (nextStep ?? "").trim();
  let primary: DraftId[] = [];
  if (/^networking$/i.test(name)) primary = ["first_touch"];
  else if (/^send application$/i.test(name)) primary = ["cv", "cover"];
  else if (/^follow up$/i.test(name)) primary = ["follow_up"];
  else if (/thank/i.test(name)) primary = ["thank_you"];
  else if (INTERVIEW.test(name)) primary = ["prep", "thank_you"];
  return { primary, more: DRAFT_IDS.filter((id) => !primary.includes(id)) };
}

export function clampMessage(text: string, max = 300): string {
  const clean = text.replace(/\s+/g, " ").replace(/[—–]/g, ", ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const stop = Math.max(cut.lastIndexOf("."), cut.lastIndexOf("?"), cut.lastIndexOf("!"));
  if (stop >= 180) return cut.slice(0, stop + 1);
  return cut.trimEnd();
}

export function linkedInTarget(input: {
  contactUrl: string | null;
  contactName: string | null;
  companyUrl: string | null;
  company: string;
}): { href: string; label: "Open LinkedIn" | "Find on LinkedIn" } {
  const contactUrl = httpUrl(input.contactUrl);
  if (contactUrl) return { href: contactUrl, label: "Open LinkedIn" };
  const companyUrl = httpUrl(input.companyUrl);
  const query = [input.contactName, input.company].filter((part) => part && part.trim()).join(" ");
  if (!query && companyUrl) return { href: companyUrl, label: "Open LinkedIn" };
  const keywords = encodeURIComponent(query || input.company || "product manager");
  return { href: `https://www.linkedin.com/search/results/people/?keywords=${keywords}`, label: "Find on LinkedIn" };
}

function httpUrl(value: string | null): string | null {
  const text = value?.trim() ?? "";
  if (!/^https?:\/\//i.test(text)) return null;
  return text;
}
