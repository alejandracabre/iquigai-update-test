"use server";

import { revalidatePath } from "next/cache";
import { formatInTimeZone } from "date-fns-tz";
import { TIMEZONE } from "@/lib/constants";
import { torontoNoon } from "@/lib/dates";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { cardView, foldCompanyInto, updateCard } from "@/lib/company-store";
import { db } from "@/lib/db";
import {
  isEnrichField,
  oneLine,
  parseFieldMeta,
  sourceUrl,
  websiteHost,
  type EnrichField,
  type EnrichPatch,
  type FieldMeta,
} from "@/lib/enrich";

type AcceptField = {
  field: string;
  value: string;
  source: string;
  overwrite?: boolean;
  allowDuplicate?: boolean;
};

export async function acceptEnrichment(input: { id: string; fields: AcceptField[] }): Promise<{
  patch: EnrichPatch;
  duplicates: { id: string; company: string }[];
}> {
  assertLocalWriteAllowed();
  const record = await db.record.findUnique({ where: { id: input.id }, include: { org: true } }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("Record not found");
  const meta = parseFieldMeta(record.fieldMeta);
  const data: Record<string, string | Date | null> = {};
  const duplicates: { id: string; company: string }[] = [];
  const at = new Date().toISOString();
  for (const item of input.fields) {
    if (!isEnrichField(item.field)) continue;
    const value = oneLine(item.value, item.field === "description" ? 180 : 240);
    const source = sourceUrl(item.source);
    if (!value || !source) continue;
    if (item.field === "fundingDate" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) continue;
    const current = currentOf(record, item.field);
    if (current && !item.overwrite) continue;
    if (item.field === "website" && !item.allowDuplicate) {
      const duplicate = await findWebsiteDuplicate(value, record.id);
      if (duplicate) {
        duplicates.push(duplicate);
        continue;
      }
    }
    data[item.field] = item.field === "fundingDate" ? torontoNoon(value) : value;
    meta[item.field] = { source, at };
  }
  if (Object.keys(data).length > 0) {
    data.fieldMeta = JSON.stringify(meta);
    const updated = await updateCard(record.id, data);
    revalidatePath("/");
    revalidatePath("/performance");
    return { patch: patchFrom(updated), duplicates };
  }
  return { patch: patchFrom(record), duplicates };
}

export async function mergeRecords(keepId: string, dropId: string): Promise<{ keepId: string; dropId: string }> {
  assertLocalWriteAllowed();
  if (!keepId || !dropId || keepId === dropId) throw new Error("Pick two different cards");
  const [keep, drop] = await Promise.all([
    db.record.findUnique({ where: { id: keepId }, include: { org: true } }).then((found) => (found ? cardView(found) : null)),
    db.record.findUnique({ where: { id: dropId }, include: { org: true } }).then((found) => (found ? cardView(found) : null)),
  ]);
  if (!keep || !drop) throw new Error("Record not found");
  await db.$transaction(async (tx) => {
    await tx.touch.updateMany({ where: { recordId: dropId }, data: { recordId: keepId } });
    await tx.contact.updateMany({ where: { recordId: dropId }, data: { recordId: keepId } });
    await tx.task.updateMany({ where: { recordId: dropId }, data: { recordId: keepId } });
    await tx.suggestion.updateMany({ where: { recordId: dropId }, data: { recordId: keepId } });
    await moveRounds(tx, keepId, dropId);
    await moveKeyed(tx.followUpDismissal, keepId, dropId);
    await moveKeyed(tx.calendarFollowUp, keepId, dropId);
    const keepOffer = await tx.offer.findUnique({ where: { recordId: keepId }, select: { id: true } });
    const dropOffer = await tx.offer.findUnique({ where: { recordId: dropId }, select: { id: true } });
    if (dropOffer && keepOffer) await tx.offer.delete({ where: { id: dropOffer.id } });
    else if (dropOffer) await tx.offer.update({ where: { id: dropOffer.id }, data: { recordId: keepId } });
    const keptPeople = new Set((await tx.personLink.findMany({ where: { recordId: keepId }, select: { personId: true } })).map((link) => link.personId));
    await tx.personLink.deleteMany({ where: { recordId: dropId, personId: { in: [...keptPeople] } } });
    await tx.personLink.updateMany({ where: { recordId: dropId }, data: { recordId: keepId } });
    await tx.draft.updateMany({ where: { recordId: dropId }, data: { recordId: keepId } });
    if (keep.companyId !== drop.companyId) await foldCompanyInto(tx, keep.companyId, drop.companyId);
    await updateCard(keepId, mergedData(keep, drop), tx);
    await tx.record.delete({ where: { id: dropId } });
    if (keep.companyId !== drop.companyId) await tx.company.delete({ where: { id: drop.companyId } });
  });
  revalidatePath("/");
  revalidatePath("/today");
  revalidatePath("/performance");
  return { keepId, dropId };
}

async function findWebsiteDuplicate(website: string, selfId: string): Promise<{ id: string; company: string } | null> {
  const host = websiteHost(website);
  if (!host) return null;
  const records = await db.record.findMany({
    where: { id: { not: selfId }, org: { website: { not: null } } },
    select: { id: true, name: true, org: true },
  }).then((rows) => rows.map(cardView));
  const match = records.find((record) => websiteHost(record.website) === host);
  if (!match) return null;
  return { id: match.id, company: match.company || match.name };
}

function currentOf(record: { fundingDate: Date | null } & Record<string, unknown>, field: EnrichField): string {
  if (field === "fundingDate") return record.fundingDate ? formatInTimeZone(record.fundingDate, TIMEZONE, "yyyy-MM-dd") : "";
  const value = record[field];
  return typeof value === "string" ? value.trim() : "";
}

function patchFrom(record: {
  website: string | null;
  companyLinkedin: string | null;
  description: string | null;
  hq: string | null;
  employees: string | null;
  fundingRound: string | null;
  fundingAmount: string | null;
  fundingDate: Date | null;
  investors: string | null;
  remotePolicy: string | null;
  openRoles: string | null;
  openRolesUrl: string | null;
  fieldMeta: string;
}): EnrichPatch {
  return {
    website: record.website,
    companyLinkedin: record.companyLinkedin,
    description: record.description,
    hq: record.hq,
    employees: record.employees,
    fundingRound: record.fundingRound,
    fundingAmount: record.fundingAmount,
    fundingDate: record.fundingDate ? record.fundingDate.toISOString() : null,
    investors: record.investors,
    remotePolicy: record.remotePolicy,
    openRoles: record.openRoles,
    openRolesUrl: record.openRolesUrl,
    fieldMeta: parseFieldMeta(record.fieldMeta),
  };
}

type KeyedDelegate = {
  findMany: (args: { where: { recordId: string } }) => Promise<{ id: string; ruleId: string; basisKey: string }[]>;
  delete: (args: { where: { id: string } }) => Promise<unknown>;
  update: (args: { where: { id: string }; data: { recordId: string } }) => Promise<unknown>;
};

async function moveKeyed(delegate: KeyedDelegate, keepId: string, dropId: string) {
  const kept = await delegate.findMany({ where: { recordId: keepId } });
  const keys = new Set(kept.map((item) => `${item.ruleId}:${item.basisKey}`));
  const dropped = await delegate.findMany({ where: { recordId: dropId } });
  for (const item of dropped) {
    if (keys.has(`${item.ruleId}:${item.basisKey}`)) await delegate.delete({ where: { id: item.id } });
    else await delegate.update({ where: { id: item.id }, data: { recordId: keepId } });
  }
}

async function moveRounds(tx: Pick<typeof db, "interviewRound">, keepId: string, dropId: string) {
  const kept = await tx.interviewRound.findMany({ where: { recordId: keepId }, select: { number: true } });
  let nextNumber = kept.reduce((max, round) => Math.max(max, round.number), 0);
  const dropped = await tx.interviewRound.findMany({ where: { recordId: dropId }, orderBy: { number: "asc" } });
  for (const round of dropped) {
    nextNumber += 1;
    await tx.interviewRound.update({ where: { id: round.id }, data: { recordId: keepId, number: nextNumber } });
  }
}

const COPY_FIELDS = [
  "company",
  "role",
  "type",
  "source",
  "link",
  "website",
  "description",
  "fundingRound",
  "fundingAmount",
  "employees",
  "pmCount",
  "hq",
  "investors",
  "companyLinkedin",
  "researchSource",
  "openRoles",
  "openRolesUrl",
  "remotePolicy",
  "remote",
  "comp",
  "pitch",
  "origin",
  "jobPostUrl",
  "hiringManager",
] as const;

function mergedData(keep: Record<string, unknown>, drop: Record<string, unknown>) {
  const data: Record<string, string | number | Date | null> = {};
  for (const field of COPY_FIELDS) {
    const kept = keep[field];
    const dropped = drop[field];
    if (typeof kept === "string" ? !kept.trim() : kept == null) {
      if (typeof dropped === "string" ? dropped.trim() : dropped != null) data[field] = dropped as string;
    }
  }
  if (keep.fundingDate == null && drop.fundingDate instanceof Date) data.fundingDate = drop.fundingDate;
  if (keep.matchRate == null && typeof drop.matchRate === "number") data.matchRate = drop.matchRate;
  if (keep.companyFit == null && typeof drop.companyFit === "number") data.companyFit = drop.companyFit;
  if (keep.rateMonthly == null && typeof drop.rateMonthly === "number") data.rateMonthly = drop.rateMonthly;
  if (typeof keep.name !== "string" || !keep.name.trim()) data.name = String(drop.name ?? "").trim() || "Untitled";
  const notes = joinNotes(keep.notes, drop.notes);
  if (notes && notes !== keep.notes) data.notes = notes;
  data.aliases = unionList(keep.aliases, drop.aliases);
  data.gmailThreadIds = unionList(keep.gmailThreadIds, drop.gmailThreadIds);
  const meta: FieldMeta = { ...parseFieldMeta(stringOf(drop.fieldMeta)), ...parseFieldMeta(stringOf(keep.fieldMeta)) };
  data.fieldMeta = JSON.stringify(meta);
  return data;
}

function joinNotes(keep: unknown, drop: unknown): string | null {
  const left = stringOf(keep).trim();
  const right = stringOf(drop).trim();
  if (!left) return right || null;
  if (!right || left === right || left.split("\n").includes(right)) return left;
  return `${left}\n${right}`;
}

function unionList(keep: unknown, drop: unknown): string {
  const values = [...jsonList(keep), ...jsonList(drop)];
  return JSON.stringify([...new Set(values)]);
}

function jsonList(value: unknown): string[] {
  try {
    const parsed = JSON.parse(stringOf(value) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.length > 0);
  } catch {
    return [];
  }
}

function stringOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}
