import { createHash } from "node:crypto";
import { isPmTitle } from "@/lib/job-boards";

export type MatchPosting = { url: string; rawText: string };

export type MatchScore = {
  score: number;
  reasons: [string, string, string];
  missing: string[];
};

export function textKey(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

export function jobDescriptionText(input: {
  jobText: string | null;
  jobPostUrl: string | null;
  postings: MatchPosting[];
}): { text: string; key: string } | null {
  const pasted = input.jobText?.replace(/\s+/g, " ").trim() ?? "";
  if (pasted.length >= 40) return { text: pasted, key: `paste:${textKey(pasted)}` };
  const usable = input.postings.filter((posting) => posting.rawText.trim().length >= 40);
  const linked = input.jobPostUrl ? usable.find((posting) => posting.url === input.jobPostUrl) : null;
  const best = linked ?? usable.sort((a, b) => b.rawText.length - a.rawText.length)[0];
  if (!best) return null;
  const text = best.rawText.replace(/\s+/g, " ").trim();
  return { text, key: `role:${textKey(text)}` };
}

export const DEFAULT_SCORE_TITLES = [
  "Senior Product Manager",
  "Senior PM",
  "Staff Product Manager",
  "Staff PM",
  "Principal Product Manager",
  "Principal PM",
  "Group Product Manager",
  "Group PM",
  "Lead Product Manager",
  "Lead PM",
  "Head of Product",
  "Director of Product",
  "Product Lead",
];

export const DEFAULT_SCORE_PLACES = ["Montreal", "Quebec", "Canada"];

export type ScoringFilter = { titles: string[]; places: string[] };

export function defaultScoringFilter(): ScoringFilter {
  return { titles: [...DEFAULT_SCORE_TITLES], places: [...DEFAULT_SCORE_PLACES] };
}

export function scoringLines(value: string | null | undefined, fallback: string[]): string[] {
  if (value == null) return [...fallback];
  return value
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function passesCheapMatch(
  input: { title: string; remote: string | null; location: string | null },
  filter: ScoringFilter = defaultScoringFilter(),
): boolean {
  const title = input.title.replace(/\s+/g, " ").trim();
  if (!titleHits(title, filter.titles)) return false;
  return placeOk(input.remote, input.location, filter.places);
}

function titleHits(title: string, phrases: string[]): boolean {
  if (!isPmTitle(title)) return false;
  const folded = fold(title);
  return phrases.some((phrase) => {
    const clean = fold(phrase);
    if (!clean) return false;
    if (clean.includes(" ")) return folded.includes(clean);
    return new RegExp(`\\b${escapeReg(clean)}\\b`, "i").test(folded);
  });
}

function placeOk(remote: string | null, location: string | null, places: string[]): boolean {
  const text = fold(`${location ?? ""}`.replace(/\s+/g, " ").trim());
  if (remote === "yes" || /\bremote\b|\bhybrid\b/i.test(text)) return true;
  if (places.some((place) => hasPlace(text, place))) return true;
  const onsite = remote === "no" || /\bonsite\b|\bon-site\b|\bin-?office\b/i.test(text);
  if (!onsite) return true;
  return !text;
}

function hasPlace(text: string, place: string): boolean {
  const clean = fold(place);
  if (!clean || !text) return false;
  return new RegExp(`\\b${escapeReg(clean)}\\b`, "i").test(text);
}

function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function escapeReg(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function scoreIsFresh(input: {
  score: number | null;
  matchCvAt: Date | null;
  matchTextKey: string | null;
  cvUpdatedAt: Date | null;
  textKey: string;
}): boolean {
  if (input.score == null || !input.matchCvAt || !input.matchTextKey || !input.cvUpdatedAt) return false;
  return input.matchCvAt.getTime() === input.cvUpdatedAt.getTime() && input.matchTextKey === input.textKey;
}

export function movedResearchFit(input: {
  matchRate: number | null;
  matchOverride: boolean;
  computed: boolean;
}): number | null {
  if (input.matchRate == null || input.matchOverride || input.computed) return null;
  return input.matchRate;
}

export function chooseCardScore(input: {
  override: boolean;
  saved: number | null;
  jobPostUrl: string | null;
  postings: { url: string; score: number | null }[];
}): number | null {
  if (input.override) return input.saved;
  const tracked = input.jobPostUrl?.trim();
  if (tracked) {
    const hit = input.postings.find((posting) => posting.url === tracked);
    return hit?.score ?? null;
  }
  const scores = input.postings.map((posting) => posting.score).filter((score): score is number => score != null);
  return scores.length ? Math.max(...scores) : null;
}

export function matchIsStale(input: {
  scored: boolean;
  matchCvAt: string | null;
  matchJdKey: string | null;
  cvUpdatedAt: string | null;
  jdKey: string | null;
}): boolean {
  if (!input.scored || !input.cvUpdatedAt || !input.jdKey) return false;
  if (!input.matchCvAt || !input.matchJdKey) return true;
  return input.matchCvAt !== input.cvUpdatedAt || bareKey(input.matchJdKey) !== bareKey(input.jdKey);
}

// Card keys were saved without the "role:" or "paste:" kind, so compare the
// text hash only.
function bareKey(key: string): string {
  return key.replace(/^(role|paste):/, "");
}

export type MatchState = "no_cv" | "no_jd" | "ready" | "scored";

// What the Match section shows: add the CV, get the description, run the
// match, or the result.
export function matchState(input: { hasCv: boolean; hasJd: boolean; score: number | null }): MatchState {
  if (input.score != null) return "scored";
  if (!input.hasCv) return "no_cv";
  if (!input.hasJd) return "no_jd";
  return "ready";
}

// The prompt for an AI tool when the app has no AI key. It names the card
// and never includes the Master CV.
export function matchHandoff(card: { id: string; name: string }): string {
  return `Match card ${card.name.trim() || "this card"} (record_id ${card.id}) against my Master CV and save it with set_match_score. Read the Master CV with get_anti_cv and the job description with get_record. Do not paste the Master CV anywhere. Do not invent facts.`;
}

export function parseMatchScore(raw: string): MatchScore | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const row = parsed as { score?: unknown; reasons?: unknown; missing?: unknown };
  const score = typeof row.score === "number" ? Math.round(row.score) : Number.NaN;
  if (!Number.isInteger(score) || score < 0 || score > 100) return null;
  const reasons = Array.isArray(row.reasons) ? row.reasons.filter((item): item is string => typeof item === "string" && item.trim().length > 0).slice(0, 3) : [];
  if (reasons.length !== 3) return null;
  const missing = Array.isArray(row.missing)
    ? row.missing.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim()).slice(0, 8)
    : [];
  return { score, reasons: [reasons[0]!.trim(), reasons[1]!.trim(), reasons[2]!.trim()], missing };
}

export function readStringList(value: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(value || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}
