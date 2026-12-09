// Rules for fixing contact names and companies. Pure, so they are tested
// without a database. The SQL in the contact-company migration and in the
// read-only count queries follows the same rules.

// A name that is not a real name yet: empty, a URL, or a LinkedIn handle such
// as "kai-r-4f2c9d1e7" or "dana-lee".
export function nameNeedsFixing(name: string | null | undefined): boolean {
  const text = (name ?? "").trim();
  if (!text || text === "Unnamed") return true;
  if (/^(https?:\/\/|www\.)/i.test(text) || /linkedin\.com\//i.test(text)) return true;
  if (/\s/.test(text)) return false;
  if (/[0-9]/.test(text) && /[-_]/.test(text)) return true;
  return /^[a-z0-9]+([-_][a-z0-9]+)+$/.test(text);
}

// A readable name from a LinkedIn URL or handle:
// "https://www.linkedin.com/in/kai-r-4f2c9d1e7/" becomes "Kai R".
// Parts with digits (the random tail LinkedIn adds) are dropped.
export function nameFromHandle(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  if (!text) return null;
  let slug = text;
  const inPath = /linkedin\.com\/in\/([^/?#]+)/i.exec(text);
  if (inPath?.[1]) slug = inPath[1];
  else if (/^(https?:\/\/|www\.)/i.test(text)) {
    const parts = text.replace(/[?#].*$/, "").split("/").filter(Boolean);
    slug = parts[parts.length - 1] ?? "";
  }
  try {
    slug = decodeURIComponent(slug);
  } catch {
    // Keep the raw text when it is not valid percent encoding.
  }
  const words = slug
    .split(/[-_.\s]+/)
    .filter((word) => word && !/[0-9]/.test(word))
    .slice(0, 3)
    .map((word) => word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase());
  const name = words.join(" ");
  return name.length >= 2 ? name : null;
}

// The suggestion for a contact's name: from the name itself when it is a URL
// or handle, otherwise from their LinkedIn URL.
export function suggestedName(name: string | null | undefined, linkedinUrl: string | null | undefined): string | null {
  if (!nameNeedsFixing(name)) return null;
  return nameFromHandle(name) ?? nameFromHandle(linkedinUrl);
}

export type CompanyRef = { id: string; name: string };

// The company to suggest for a contact with no company: the one company of
// every card they are linked to. Two or more companies, or no cards, suggest
// nothing. The migration uses the same rule.
export function companySuggestion(companyId: string | null | undefined, cardCompanies: CompanyRef[]): CompanyRef | null {
  if (companyId) return null;
  const unique = new Map(cardCompanies.map((company) => [company.id, company]));
  if (unique.size !== 1) return null;
  return [...unique.values()][0] ?? null;
}

// add_contact for a LinkedIn URL that is already saved: fill a name that is
// empty, a URL or a handle, and an empty title. A real name or title is kept.
export function addContactPatch(
  existing: { firstName: string; lastName: string; title: string | null },
  incoming: { name: string; position: string | null },
): { firstName?: string; lastName?: string; title?: string } {
  const patch: { firstName?: string; lastName?: string; title?: string } = {};
  const current = `${existing.firstName} ${existing.lastName}`.trim();
  const name = incoming.name.trim();
  if (name && !nameNeedsFixing(name) && nameNeedsFixing(current)) {
    const parts = name.split(/\s+/);
    patch.firstName = parts[0] ?? "";
    patch.lastName = parts.slice(1).join(" ");
  }
  const position = incoming.position?.trim();
  if (position && !existing.title?.trim()) patch.title = position;
  return patch;
}

// Linking a contact to a card: a contact with no company takes the card's
// company. A contact who already has a company keeps it.
export function companyOnLink(
  person: { companyId: string | null; company: string | null },
  card: { companyId: string; companyName: string },
): { companyId: string; company: string } | null {
  if (person.companyId) return null;
  return { companyId: card.companyId, company: person.company?.trim() || card.companyName };
}

export type ContactFields = {
  firstName: string;
  lastName: string;
  title: string | null;
  company: string | null;
  companyId: string | null;
  email: string | null;
  relationship: string;
};

export type ContactChange = { field: "name" | "title" | "company" | "email" | "relationship"; from: string | null; to: string | null };

// update_contact: the fields to write and what changed, from what was sent.
// Fields not sent stay as they are. A company comes already resolved.
export function planContactUpdate(
  existing: ContactFields,
  input: { name: string | null; title: string | null; company: CompanyRef | null; email: string | null; relationship: string | null },
): { patch: Partial<ContactFields>; changes: ContactChange[] } {
  const patch: Partial<ContactFields> = {};
  const changes: ContactChange[] = [];
  const name = input.name?.trim();
  const currentName = `${existing.firstName} ${existing.lastName}`.trim();
  if (name && name !== currentName) {
    const parts = name.split(/\s+/);
    patch.firstName = parts[0] ?? "";
    patch.lastName = parts.slice(1).join(" ");
    changes.push({ field: "name", from: currentName || null, to: name });
  }
  const title = input.title?.trim();
  if (title && title !== (existing.title ?? "")) {
    patch.title = title;
    changes.push({ field: "title", from: existing.title, to: title });
  }
  if (input.company && input.company.id !== existing.companyId) {
    patch.companyId = input.company.id;
    patch.company = input.company.name;
    changes.push({ field: "company", from: existing.company, to: input.company.name });
  }
  const email = input.email?.trim();
  if (email && email !== (existing.email ?? "")) {
    patch.email = email;
    changes.push({ field: "email", from: existing.email, to: email });
  }
  if (input.relationship && input.relationship !== existing.relationship) {
    patch.relationship = input.relationship;
    changes.push({ field: "relationship", from: existing.relationship, to: input.relationship });
  }
  return { patch, changes };
}
