// Collapsible sections in the card window: order, which open by default, the
// one-line summary each title shows, and the open state kept in this browser.
import { formatDisplayDate } from "@/lib/dates";
import { boardFromUrl, type FoundBoard } from "@/lib/job-boards";

export const OPPORTUNITY_SECTIONS = [
  { id: "next", title: "Next step" },
  { id: "jd", title: "Job description" },
  { id: "match", title: "Match" },
  { id: "rounds", title: "Interview rounds" },
  { id: "touches", title: "Touches" },
  { id: "drafts", title: "Drafts" },
  { id: "notes", title: "Notes" },
] as const;

export const COMPANY_SECTIONS = [
  { id: "basics", title: "Basics" },
  { id: "funding", title: "Funding" },
  { id: "hiring", title: "Hiring" },
  { id: "others", title: "Other opportunities" },
] as const;

export type SectionId = (typeof OPPORTUNITY_SECTIONS)[number]["id"] | (typeof COMPANY_SECTIONS)[number]["id"];

const OPEN_BY_DEFAULT = new Set<SectionId>(["next", "jd", "match", "basics"]);

export const SECTIONS_KEY = "ale-crm-drawer-sections";

export function sectionOpen(saved: Record<string, boolean>, id: SectionId): boolean {
  return typeof saved[id] === "boolean" ? saved[id] : OPEN_BY_DEFAULT.has(id);
}

export function readSections(): Record<string, boolean> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SECTIONS_KEY) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function writeSections(saved: Record<string, boolean>): void {
  try {
    window.localStorage.setItem(SECTIONS_KEY, JSON.stringify(saved));
  } catch {
    // Storage can be off in private windows. Sections still open and close.
  }
}

const BOARD_LABELS: Partial<Record<FoundBoard["board"], string>> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  workable: "Workable",
  smartrecruiters: "SmartRecruiters",
  bamboohr: "BambooHR",
  breezy: "Breezy",
  recruitee: "Recruitee",
  personio: "Personio",
  jazzhr: "JazzHR",
  pinpoint: "Pinpoint",
  teamtailor: "Teamtailor",
  rippling: "Rippling",
  dover: "Dover",
  gem: "Gem",
  jobvite: "Jobvite",
  icims: "iCIMS",
  workday: "Workday",
};

// "Ashby post", "LinkedIn post", "example.com post".
export function jobPostSummary(url: string, hasText: boolean): string {
  const link = url.trim();
  if (!link) return hasText ? "Saved" : "None yet";
  const board = boardFromUrl(link);
  const label = board ? BOARD_LABELS[board.board] : null;
  if (label) return `${label} post`;
  try {
    const host = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`).hostname.replace(/^www\./, "");
    if (host.endsWith("linkedin.com")) return "LinkedIn post";
    return `${host} post`;
  } catch {
    return "Job post";
  }
}

// 80 and up strong, 65 to 79 good, 50 to 64 fair, under 50 weak.
export function matchWord(score: number): string {
  if (score >= 80) return "strong";
  if (score >= 65) return "good";
  if (score >= 50) return "fair";
  return "weak";
}

export function matchSummary(score: number | null): string {
  return score == null ? "Not run" : `${score}, ${matchWord(score)}`;
}

export function nextStepSummary(nextStep: string, dateIso: string | null): string {
  const text = nextStep.trim();
  const date = dateIso ? formatDisplayDate(new Date(dateIso)) : "";
  if (!text) return date || "None";
  return date ? `${text} · ${date}` : text;
}

// "5, last Dec 8" or "None yet".
export function countSummary(count: number, lastIso: string | null): string {
  if (!count) return "None yet";
  return lastIso ? `${count}, last ${formatDisplayDate(new Date(lastIso))}` : String(count);
}

export function notesSummary(text: string, words = 6): string {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Empty";
  return parts.length > words ? `${parts.slice(0, words).join(" ")}...` : parts.join(" ");
}
