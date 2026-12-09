// Roles a contact can have on a card. Older free-text roles stay as written.
export const CONTACT_ROLES = ["Founder", "Hiring manager", "Recruiter", "Interviewer", "Client", "Referrer", "Other"] as const;

// The list to show for one link: the standard roles, plus the saved value
// when it is not one of them, so nothing is lost.
export function contactRoleChoices(current: string | null | undefined): string[] {
  const value = current?.trim() ?? "";
  const list: string[] = [...CONTACT_ROLES];
  if (value && !list.some((role) => role.toLowerCase() === value.toLowerCase())) list.unshift(value);
  return list;
}

// The role a contact's title suggests, or null:
// founder, co-founder, CEO, owner: Founder
// recruiter, talent, sourcer, people partner: Recruiter
// head of product, VP product, director of product, CPO, product lead: Hiring manager
export function suggestRole(title: string | null | undefined): (typeof CONTACT_ROLES)[number] | null {
  const text = ` ${(title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  if (!text.trim()) return null;
  // "Product owner" is a product role, not an owner of the company.
  const owner = / owner /.test(text) && !/ product owner /.test(text);
  if (/ (co ?founder|founder|founding partner|ceo) /.test(text) || owner) return "Founder";
  if (/ (recruiter|recruiting|talent|sourcer|people partner) /.test(text)) return "Recruiter";
  if (/ (head of product|vp product|vp of product|vice president product|vice president of product|director of product|product director|cpo|chief product officer|product lead|lead product) /.test(text)) return "Hiring manager";
  return null;
}

// The role to save when linking: a role that was chosen wins, a role already
// set is never replaced by a suggestion, and an empty role takes the
// suggestion from the title.
export function roleOnLink(input: { chosen: string | null | undefined; saved: string | null | undefined; title: string | null | undefined }): string | null {
  const chosen = input.chosen?.trim();
  if (chosen) return chosen;
  const saved = input.saved?.trim();
  if (saved) return saved;
  return suggestRole(input.title);
}
