// Empty and loading text for the card window, so no column is ever a blank area.
export const EMPTY_TEXT = {
  scope: "No scope yet. Paste it here.",
  jobPost: "No job post yet. Paste the link here.",
  website: "No website yet. Paste it here.",
  description: "Nothing here yet. Paste what they do.",
  rounds: "No interview rounds yet.",
  contacts: "No contacts on this card yet.",
  contactsLoading: "Loading contacts...",
  draftsLoading: "Loading drafts...",
  loadFailed: "Couldn't load this part of the card.",
} as const;

export type ColumnInput = {
  pipeline: "job" | "fractional";
  loading: boolean;
  failed: boolean;
  pitch: string;
  jobPostUrl: string;
  website: string;
  description: string;
  rounds: number;
  contacts: number;
};

// The text each column shows when a part of it has nothing to show.
// Each column always has at least one line, even for a card with no data.
export function columnNotes(input: ColumnInput): { opportunity: string[]; company: string[]; contacts: string[] } {
  const opportunity: string[] = [];
  if (input.pipeline === "fractional" && !input.pitch.trim()) opportunity.push(EMPTY_TEXT.scope);
  if (input.pipeline === "job" && !input.jobPostUrl.trim()) opportunity.push(EMPTY_TEXT.jobPost);
  if (input.pipeline === "job" && !input.loading && !input.failed && input.rounds === 0) opportunity.push(EMPTY_TEXT.rounds);
  const company: string[] = [];
  if (!input.website.trim()) company.push(EMPTY_TEXT.website);
  if (!input.description.trim()) company.push(EMPTY_TEXT.description);
  const contacts: string[] = [];
  if (input.failed) contacts.push(EMPTY_TEXT.loadFailed);
  else if (input.loading) contacts.push(EMPTY_TEXT.contactsLoading);
  else if (input.contacts === 0) contacts.push(EMPTY_TEXT.contacts);
  if (input.failed) opportunity.push(EMPTY_TEXT.loadFailed);
  return { opportunity, company, contacts };
}
