// Draft types, the pipelines that offer them, and the save_draft kind words
// that map to them.
import type { Pipeline } from "@/lib/constants";

export const DRAFT_TYPES = ["tailored_cv", "cover_letter", "proposal", "email_first_touch", "email_follow_up", "linkedin_message", "thank_you"] as const;
export type DraftType = (typeof DRAFT_TYPES)[number];

export const DRAFT_TYPE_LABELS: Record<DraftType, string> = {
  tailored_cv: "Tailored CV",
  cover_letter: "Cover letter",
  proposal: "Proposal",
  email_first_touch: "Email first touch",
  email_follow_up: "Email follow-up",
  linkedin_message: "LinkedIn message",
  thank_you: "Thank you note",
};

const SHARED: DraftType[] = ["email_first_touch", "email_follow_up", "linkedin_message", "thank_you"];
const BY_PIPELINE: Record<Pipeline, DraftType[]> = {
  job: ["tailored_cv", "cover_letter", ...SHARED],
  fractional: ["proposal", ...SHARED],
};

export function draftTypesFor(pipeline: Pipeline): DraftType[] {
  return BY_PIPELINE[pipeline] ?? SHARED;
}

export function isDraftType(value: string): value is DraftType {
  return (DRAFT_TYPES as readonly string[]).includes(value);
}

export function isEmailDraft(type: DraftType): boolean {
  return type === "email_first_touch" || type === "email_follow_up" || type === "thank_you";
}

// save_draft kind words. The first three are the original ones.
export const SAVE_DRAFT_KINDS = ["first touch", "follow-up", "cover letter", "cv", "proposal", "linkedin message", "thank you"] as const;
export type SaveDraftKind = (typeof SAVE_DRAFT_KINDS)[number];

export const KIND_TO_TYPE: Record<SaveDraftKind, DraftType> = {
  "first touch": "email_first_touch",
  "follow-up": "email_follow_up",
  "cover letter": "cover_letter",
  cv: "tailored_cv",
  proposal: "proposal",
  "linkedin message": "linkedin_message",
  "thank you": "thank_you",
};

// Number of [confirm: ...] markers still in a CV or cover letter.
export function confirmCount(text: string): number {
  return (text.match(/\[confirm:[^\]]*\]/gi) ?? []).length;
}
