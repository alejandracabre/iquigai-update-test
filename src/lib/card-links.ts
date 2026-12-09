const JOB_BOARDS = [
  "linkedin.com",
  "greenhouse.io",
  "lever.co",
  "ashbyhq.com",
  "careerpuck.com",
  "myworkdayjobs.com",
  "workable.com",
  "smartrecruiters.com",
  "icims.com",
  "jobvite.com",
  "breezy.hr",
  "recruitee.com",
  "rippling.com",
  "bamboohr.com",
  "pinpointhq.com",
  "teamtailor.com",
  "applytojob.com",
  "personio.com",
  "personio.de",
  "gem.com",
  "dover.com",
  "dover.io",
  "jazz.co",
  "comeet.com",
  "comeet.co",
];

const CAREER_LABELS = new Set(["jobs", "job", "careers", "career", "apply", "boards", "hire", "hiring", "work", "join", "openings", "talent"]);
const PUBLIC_SUFFIXES = new Set(["co.uk", "com.au", "co.nz", "com.br", "co.jp", "com.mx"]);

export type CardLinkInput = {
  website: string | null;
  jobPostUrl: string | null;
  companyLinkedin: string | null;
  company: string | null;
  name: string;
};

export function looksLikeUrl(value: string | null | undefined): boolean {
  const text = value?.trim() ?? "";
  return /^https?:\/\//i.test(text) || /^www\./i.test(text);
}

export function companyNameFromUrl(value: string): string {
  const host = hostname(absoluteUrl(value.trim())) ?? "";
  const label = host.split(".")[0] ?? "";
  const withoutWith = label.replace(/^with/i, "");
  const word = withoutWith.length >= 5 ? withoutWith : label;
  if (!word) return "Company";
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function absorbUrlFields(input: { name: string; company: string | null; website: string | null }): {
  name: string;
  company: string | null;
  website: string | null;
} {
  const name = input.name.trim();
  const company = input.company?.trim() ?? "";
  const website = input.website?.trim() ?? "";
  const nameIsUrl = looksLikeUrl(name);
  const companyIsUrl = looksLikeUrl(company);
  if (!nameIsUrl && !companyIsUrl) return { name, company: company || null, website: website || null };
  const href = absoluteUrl(companyIsUrl ? company : name);
  const derived = companyNameFromUrl(href);
  const host = hostname(href);
  return {
    name: nameIsUrl ? derived : name || derived,
    company: companyIsUrl ? derived : company || null,
    website: website || (host && isJobBoard(host) ? null : href),
  };
}

export function displayCompany(card: { company: string | null; name: string }): { title: string; subtitle: string | null } {
  const company = card.company?.trim() ?? "";
  const name = card.name.trim();
  const title = (!looksLikeUrl(name) && name) || (!looksLikeUrl(company) && company) || name || company || "Untitled";
  const subtitle = company && !looksLikeUrl(company) && company.toLowerCase() !== title.toLowerCase() ? company : null;
  return { title, subtitle };
}

export function linkedinSearchHref(name: string): string | null {
  const query = name.trim();
  if (!query || looksLikeUrl(query)) return null;
  return `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(query)}`;
}

export function cardLinkSet(card: CardLinkInput): {
  website: { href: string; label: string } | null;
  linkedin: { href: string; saved: boolean; title: string } | null;
  jobPost: string | null;
} {
  const title = displayCompany(card).title;
  return {
    website: websiteLink(card.website, card.jobPostUrl, card.company, card.name),
    linkedin: linkedinLink(card.companyLinkedin, looksLikeUrl(title) ? "" : title),
    jobPost: card.jobPostUrl?.trim() ? absoluteUrl(card.jobPostUrl.trim()) : null,
  };
}

function websiteLink(website: string | null, jobPostUrl: string | null, company: string | null, name: string): { href: string; label: string } | null {
  const stored = websiteLinkFrom(website?.trim() ?? "");
  if (stored) return stored;
  const pasted = [company, name].map((value) => value?.trim() ?? "").find((value) => looksLikeUrl(value));
  const fromName = pasted ? websiteLinkFrom(pasted) : null;
  if (fromName) return fromName;
  const domain = companyDomain(jobPostUrl?.trim() ? hostname(absoluteUrl(jobPostUrl.trim())) : null);
  if (!domain) return null;
  return { href: `https://${domain}`, label: domain };
}

function websiteLinkFrom(value: string): { href: string; label: string } | null {
  if (!value) return null;
  const href = absoluteUrl(value);
  const domain = companyDomain(hostname(href));
  if (!domain) return null;
  return { href, label: domain };
}

function companyDomain(host: string | null): string | null {
  if (!host) return null;
  const bare = host.replace(/^www\./i, "").toLowerCase();
  if (!bare || isJobBoard(bare)) return null;
  const parts = bare.split(".");
  if (parts.length >= 3 && CAREER_LABELS.has(parts[0] ?? "")) {
    const rest = parts.slice(1).join(".");
    if (!PUBLIC_SUFFIXES.has(rest)) return rest;
  }
  return bare;
}

function linkedinLink(companyLinkedin: string | null, company: string): { href: string; saved: boolean; title: string } | null {
  const saved = companyLinkedin?.trim();
  if (saved) return { href: absoluteUrl(saved), saved: true, title: "Open LinkedIn page" };
  const href = linkedinSearchHref(company);
  if (!href) return null;
  return { href, saved: false, title: `Search LinkedIn for ${company.trim()}` };
}

function absoluteUrl(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function hostname(value: string): string | null {
  try {
    return new URL(value).hostname.replace(/^www\./i, "");
  } catch {
    return null;
  }
}

function isJobBoard(host: string): boolean {
  return JOB_BOARDS.some((board) => host === board || host.endsWith(`.${board}`));
}
