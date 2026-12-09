// Pure helpers for cards and their shared Company. No database access, so
// tests can import them. company-store.ts re-exports everything here.
import type { Company } from "@/generated/prisma/client";
import { COMPANY_FIELDS, companyNameKey, domainKey, isCompanyField, type CompanyField } from "@/lib/company-groups";

export type CompanyValues = Pick<Company, CompanyField>;

// The flat card shape adds these keys from the Company.
export type CardCompany = CompanyValues & { company: string; aliases: string; companyId: string };

function parseMeta(value: string | null | undefined): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// Card notes for card fields, company notes for company fields.
export function mergeFieldMeta(cardMeta: string | null | undefined, companyMeta: string | null | undefined): string {
  const merged: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parseMeta(cardMeta))) if (!isCompanyField(key)) merged[key] = value;
  for (const [key, value] of Object.entries(parseMeta(companyMeta))) if (isCompanyField(key)) merged[key] = value;
  return JSON.stringify(merged);
}

export function cardView<R extends { org: Company }>(record: R): Omit<R, "org"> & CardCompany {
  const { org, ...card } = record;
  const values = Object.fromEntries(COMPANY_FIELDS.map((field) => [field, org[field]])) as CompanyValues;
  const view = { ...card, ...values, company: org.name, aliases: org.aliases, companyId: org.id } as Omit<R, "org"> & CardCompany;
  if ("fieldMeta" in card) (view as unknown as { fieldMeta: string }).fieldMeta = mergeFieldMeta((card as { fieldMeta: string }).fieldMeta, org.fieldMeta);
  return view;
}

export const withCompany = { org: true } as const;

export type Patch = Record<string, unknown>;

// Splits a flat card patch into the card part and the company part.
export function splitCardPatch(data: Patch): { card: Patch; company: Patch } {
  const card: Patch = {};
  const company: Patch = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (key === "company") {
      const name = typeof value === "string" ? value.trim() : "";
      if (name) {
        company.name = name;
        company.nameKey = companyNameKey(name);
      }
    } else if (key === "aliases") company.aliases = typeof value === "string" ? value : JSON.stringify(value);
    else if (key === "fieldMeta") {
      const meta = parseMeta(typeof value === "string" ? value : JSON.stringify(value));
      const cardMeta = Object.fromEntries(Object.entries(meta).filter(([field]) => !isCompanyField(field)));
      const companyMeta = Object.fromEntries(Object.entries(meta).filter(([field]) => isCompanyField(field)));
      // A fieldMeta patch is always the full merged set (cardView's shape),
      // so each side is replaced with its own part.
      card.fieldMeta = JSON.stringify(cardMeta);
      company.fieldMeta = JSON.stringify(companyMeta);
    } else if (isCompanyField(key)) {
      company[key] = value;
      if (key === "website") company.domain = domainKey(typeof value === "string" ? value : null);
    } else card[key] = value;
  }
  return { card, company };
}
