"use server";

import { revalidatePath } from "next/cache";
import { parseAliases } from "@/lib/aliases";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { cardView, foldCompanyInto, updateCard } from "@/lib/company-store";
import { db } from "@/lib/db";
import { MERGE_FIELDS, pairKey, type MergeField } from "@/lib/duplicates";
import { forwardStep } from "@/lib/steps";

const UNDO_MS = 45_000;
const DATE_KEYS = new Set([
  "firstContactDate",
  "lastTouchDate",
  "nextStepDate",
  "fundingDate",
  "matchCvAt",
  "rolesCheckedAt",
  "stageEnteredAt",
  "createdAt",
  "updatedAt",
  "date",
  "doneAt",
  "plannedAt",
  "postedAt",
  "capturedAt",
  "connectedOn",
  "sentAt",
  "snoozeUntil",
  "seenAt",
]);

type Row = Record<string, unknown>;
type Snapshot = {
  keep: Row;
  drop: Row;
  moved: { model: string; id: string }[];
  removed: { model: string; data: Row }[];
  created: { model: string; id: string }[];
  // The kept card's company before the merge. Set when the merge changed it.
  keepCompany?: Row;
  // The dropped card's company, when it was a different company. The merge
  // folds it into the kept company and deletes it; undo puts it back.
  dropCompany?: Row;
};

export async function mergeDuplicates(input: {
  keepId: string;
  dropId: string;
  choices: { field: string; use: "keep" | "drop" }[];
  allowCrossPipeline?: boolean;
  reopen?: boolean;
}): Promise<{ logId: string; keepId: string; dropId: string; keepName: string; dropName: string }> {
  assertLocalWriteAllowed();
  if (!input.keepId || !input.dropId || input.keepId === input.dropId) throw new Error("Pick two different cards.");
  const [keepRow, dropRow] = await Promise.all([
    db.record.findUnique({ where: { id: input.keepId }, include: { org: true } }),
    db.record.findUnique({ where: { id: input.dropId }, include: { org: true } }),
  ]);
  if (!keepRow || !dropRow) throw new Error("Record not found");
  const keep = cardView(keepRow);
  const drop = cardView(dropRow);
  const twoCompanies = keepRow.companyId !== dropRow.companyId;
  if (keep.pipeline !== drop.pipeline && !input.allowCrossPipeline) {
    throw new Error("These cards are in different pipelines. Confirm that before merging.");
  }
  const choices = new Map(input.choices.filter((choice) => isMergeField(choice.field)).map((choice) => [choice.field, choice.use]));
  const { org: keepOrg, ...keepCard } = keepRow;
  const { org: dropOrg, ...dropCard } = dropRow;
  const snapshot: Snapshot = {
    keep: plain(keepCard),
    drop: plain(dropCard),
    moved: [],
    removed: [],
    created: [],
    keepCompany: plain(keepOrg),
    ...(twoCompanies ? { dropCompany: plain(dropOrg) } : {}),
  };
  const reopen = Boolean(input.reopen && keep.stage === "Lead" && (drop.stage === "Discarded" || drop.stage === "Lost"));
  const log = await db.$transaction(async (tx) => {
    await moveSimple(tx.touch, "touch", keep.id, drop.id, snapshot);
    await moveSimple(tx.task, "task", keep.id, drop.id, snapshot);
    await moveSimple(tx.suggestion, "suggestion", keep.id, drop.id, snapshot);
    await moveContacts(tx, keep.id, drop.id, snapshot);
    await movePersonLinks(tx, keep.id, drop.id, snapshot);
    await moveRounds(tx, keep.id, drop.id, snapshot);
    await moveJourney(tx, keep.id, drop.id, snapshot);
    await movePostings(tx, keep.id, drop.id, snapshot);
    await moveFollowUps(tx, keep.id, drop.id, snapshot);
    await moveCalendar(tx, keep.id, drop.id, snapshot);
    await moveOffer(tx, keep.id, drop.id, snapshot);
    await moveSimple(tx.draft, "draft", keep.id, drop.id, snapshot);
    if (twoCompanies) await foldCompany(tx, keepRow.companyId, dropRow.companyId, drop.id, snapshot);
    await updateCard(keep.id, mergedFields(keep, drop, choices), tx);
    if (reopen) {
      const now = new Date();
      const touch = await tx.touch.create({
        data: { recordId: keep.id, date: now, channel: "other", summary: "Reopened: new roles found", direction: "out" },
      });
      snapshot.created.push({ model: "touch", id: touch.id });
      await tx.record.update({ where: { id: keep.id }, data: { lastTouchDate: now } });
    }
    await tx.record.delete({ where: { id: drop.id } });
    if (twoCompanies) await tx.company.delete({ where: { id: dropRow.companyId } });
    return tx.mergeLog.create({
      data: {
        keepId: keep.id,
        dropId: drop.id,
        keepName: keep.company || keep.name,
        dropName: drop.company || drop.name,
        snapshot: JSON.stringify(snapshot),
      },
    });
  });
  revalidatePath("/");
  revalidatePath("/today");
  revalidatePath("/performance");
  revalidatePath("/settings");
  return { logId: log.id, keepId: keep.id, dropId: drop.id, keepName: log.keepName, dropName: log.dropName };
}

export async function dismissDuplicate(leftId: string, rightId: string) {
  assertLocalWriteAllowed();
  if (!leftId || !rightId || leftId === rightId) throw new Error("Pick two different cards.");
  const [left, right] = pairKey(leftId, rightId).split(":");
  if (!left || !right) throw new Error("Pick two different cards.");
  const found = await db.record.count({ where: { id: { in: [left, right] } } });
  if (found !== 2) throw new Error("Record not found");
  await db.duplicateDismissal.upsert({
    where: { leftId_rightId: { leftId: left, rightId: right } },
    create: { leftId: left, rightId: right },
    update: {},
  });
  revalidatePath("/");
  return pairKey(left, right);
}

export async function undoDuplicateMerge(logId: string) {
  assertLocalWriteAllowed();
  const log = await db.mergeLog.findUnique({ where: { id: logId } });
  if (!log || log.undoneAt) throw new Error("That merge is already undone.");
  if (Date.now() - log.createdAt.getTime() > UNDO_MS) throw new Error("The undo window has closed.");
  const snapshot = JSON.parse(log.snapshot) as Snapshot;
  await db.$transaction(async (tx) => {
    for (const item of snapshot.created ?? []) {
      if (item.model === "touch") await tx.touch.deleteMany({ where: { id: item.id } });
    }
    if (snapshot.dropCompany) await tx.company.create({ data: revive(snapshot.dropCompany) as never });
    if (snapshot.keepCompany) {
      const companyData = revive(snapshot.keepCompany);
      const companyId = String(companyData.id);
      delete companyData.id;
      delete companyData.createdAt;
      delete companyData.updatedAt;
      await tx.company.update({ where: { id: companyId }, data: companyData as never });
    }
    const keepData = revive(snapshot.keep);
    delete keepData.id;
    delete keepData.createdAt;
    delete keepData.updatedAt;
    await tx.record.update({ where: { id: log.keepId }, data: keepData as never });
    await tx.record.create({ data: revive(snapshot.drop) as never });
    const dropCompanyId = snapshot.dropCompany ? String(snapshot.dropCompany.id) : null;
    for (const item of snapshot.moved) await assign(tx, item.model, item.id, log.dropId, dropCompanyId);
    for (const item of snapshot.removed) await createRow(tx, item.model, revive(item.data));
    await tx.mergeLog.update({ where: { id: log.id }, data: { undoneAt: new Date() } });
  });
  revalidatePath("/");
  revalidatePath("/today");
  revalidatePath("/settings");
}

async function moveSimple(
  delegate: { findMany: (args: { where: { recordId: string }; select: { id: true } }) => Promise<{ id: string }[]>; updateMany: (args: { where: { recordId: string }; data: { recordId: string } }) => Promise<unknown> },
  model: string,
  keepId: string,
  dropId: string,
  snapshot: Snapshot,
) {
  const rows = await delegate.findMany({ where: { recordId: dropId }, select: { id: true } });
  if (!rows.length) return;
  snapshot.moved.push(...rows.map((row) => ({ model, id: row.id })));
  await delegate.updateMany({ where: { recordId: dropId }, data: { recordId: keepId } });
}

async function moveContacts(tx: Tx, keepId: string, dropId: string, snapshot: Snapshot) {
  const kept = await tx.contact.findMany({ where: { recordId: keepId }, select: { linkedinUrl: true } });
  const urls = new Set(kept.map((item) => item.linkedinUrl).filter((url): url is string => Boolean(url)));
  const dropped = await tx.contact.findMany({ where: { recordId: dropId } });
  for (const contact of dropped) {
    if (contact.linkedinUrl && urls.has(contact.linkedinUrl)) {
      snapshot.removed.push({ model: "contact", data: plain(contact) });
      await tx.contact.delete({ where: { id: contact.id } });
      continue;
    }
    snapshot.moved.push({ model: "contact", id: contact.id });
    await tx.contact.update({ where: { id: contact.id }, data: { recordId: keepId } });
  }
}

async function movePersonLinks(tx: Tx, keepId: string, dropId: string, snapshot: Snapshot) {
  const kept = await tx.personLink.findMany({ where: { recordId: keepId }, select: { personId: true } });
  const people = new Set(kept.map((item) => item.personId));
  const dropped = await tx.personLink.findMany({ where: { recordId: dropId } });
  for (const link of dropped) {
    if (people.has(link.personId)) {
      snapshot.removed.push({ model: "personLink", data: plain(link) });
      await tx.personLink.delete({ where: { id: link.id } });
      continue;
    }
    snapshot.moved.push({ model: "personLink", id: link.id });
    await tx.personLink.update({ where: { id: link.id }, data: { recordId: keepId } });
  }
}

async function moveRounds(tx: Tx, keepId: string, dropId: string, snapshot: Snapshot) {
  const kept = await tx.interviewRound.findMany({ where: { recordId: keepId }, select: { number: true } });
  let nextNumber = kept.reduce((max, round) => Math.max(max, round.number), 0);
  const dropped = await tx.interviewRound.findMany({ where: { recordId: dropId }, orderBy: { number: "asc" } });
  for (const round of dropped) {
    nextNumber += 1;
    snapshot.moved.push({ model: "interviewRound", id: round.id });
    snapshot.removed.push({ model: "interviewRoundNumber", data: { id: round.id, number: round.number } });
    await tx.interviewRound.update({ where: { id: round.id }, data: { recordId: keepId, number: nextNumber } });
  }
}

async function moveJourney(tx: Tx, keepId: string, dropId: string, snapshot: Snapshot) {
  const max = await tx.journeyStep.aggregate({ where: { recordId: keepId }, _max: { position: true } });
  let position = (max._max.position ?? 0) + 1;
  const dropped = await tx.journeyStep.findMany({ where: { recordId: dropId }, orderBy: { position: "asc" } });
  for (const step of dropped) {
    snapshot.moved.push({ model: "journeyStep", id: step.id });
    snapshot.removed.push({ model: "journeyStepPosition", data: { id: step.id, position: step.position } });
    await tx.journeyStep.update({ where: { id: step.id }, data: { recordId: keepId, position } });
    position += 1;
  }
}

async function movePostings(tx: Tx, keepId: string, dropId: string, snapshot: Snapshot) {
  const kept = await tx.jobDescription.findMany({ where: { recordId: keepId }, select: { url: true } });
  const urls = new Set(kept.map((item) => item.url));
  const dropped = await tx.jobDescription.findMany({ where: { recordId: dropId } });
  for (const posting of dropped) {
    if (urls.has(posting.url)) {
      snapshot.removed.push({ model: "jobDescription", data: plain(posting) });
      await tx.jobDescription.delete({ where: { id: posting.id } });
      continue;
    }
    snapshot.moved.push({ model: "jobDescription", id: posting.id });
    await tx.jobDescription.update({ where: { id: posting.id }, data: { recordId: keepId } });
  }
}

// Folds the dropped card's company into the kept one: its other cards,
// contacts and role alerts move over. The company row itself is deleted after
// the dropped card is gone.
async function foldCompany(tx: Tx, keepCompanyId: string, dropCompanyId: string, dropId: string, snapshot: Snapshot) {
  const moved = await foldCompanyInto(tx, keepCompanyId, dropCompanyId);
  // The dropped card is recreated with its old company on undo, so only the
  // other cards are recorded as moved.
  for (const id of moved.cards) if (id !== dropId) snapshot.moved.push({ model: "companyRecord", id });
  for (const id of moved.people) snapshot.moved.push({ model: "companyPerson", id });
  for (const id of moved.movedAlerts) snapshot.moved.push({ model: "roleAlert", id });
  for (const data of moved.removedAlerts) snapshot.removed.push({ model: "roleAlert", data });
}

async function moveFollowUps(tx: Tx, keepId: string, dropId: string, snapshot: Snapshot) {
  const kept = await tx.followUpDismissal.findMany({ where: { recordId: keepId }, select: { ruleId: true, basisKey: true } });
  const keys = new Set(kept.map((item) => `${item.ruleId}:${item.basisKey}`));
  const dropped = await tx.followUpDismissal.findMany({ where: { recordId: dropId } });
  for (const item of dropped) {
    if (keys.has(`${item.ruleId}:${item.basisKey}`)) {
      snapshot.removed.push({ model: "followUpDismissal", data: plain(item) });
      await tx.followUpDismissal.delete({ where: { id: item.id } });
      continue;
    }
    snapshot.moved.push({ model: "followUpDismissal", id: item.id });
    await tx.followUpDismissal.update({ where: { id: item.id }, data: { recordId: keepId } });
  }
}

async function moveCalendar(tx: Tx, keepId: string, dropId: string, snapshot: Snapshot) {
  const kept = await tx.calendarFollowUp.findMany({ where: { recordId: keepId }, select: { ruleId: true, basisKey: true } });
  const keys = new Set(kept.map((item) => `${item.ruleId}:${item.basisKey}`));
  const dropped = await tx.calendarFollowUp.findMany({ where: { recordId: dropId } });
  for (const item of dropped) {
    if (keys.has(`${item.ruleId}:${item.basisKey}`)) {
      snapshot.removed.push({ model: "calendarFollowUp", data: plain(item) });
      await tx.calendarFollowUp.delete({ where: { id: item.id } });
      continue;
    }
    snapshot.moved.push({ model: "calendarFollowUp", id: item.id });
    await tx.calendarFollowUp.update({ where: { id: item.id }, data: { recordId: keepId } });
  }
}

async function moveOffer(tx: Tx, keepId: string, dropId: string, snapshot: Snapshot) {
  const keepOffer = await tx.offer.findUnique({ where: { recordId: keepId } });
  const dropOffer = await tx.offer.findUnique({ where: { recordId: dropId } });
  if (!dropOffer) return;
  if (keepOffer) {
    snapshot.removed.push({ model: "offer", data: plain(dropOffer) });
    await tx.offer.delete({ where: { id: dropOffer.id } });
    return;
  }
  snapshot.moved.push({ model: "offer", id: dropOffer.id });
  await tx.offer.update({ where: { id: dropOffer.id }, data: { recordId: keepId } });
}

function mergedFields(keep: RowRecord, drop: RowRecord, choices: Map<string, "keep" | "drop">) {
  const data: Record<string, string | number | boolean | Date | null> = {};
  for (const [field] of MERGE_FIELDS) {
    const choice = choices.get(field);
    const kept = valueOf(keep, field);
    const dropped = valueOf(drop, field);
    if (choice === "drop" && dropped != null && dropped !== "") data[field] = dropped;
    else if ((kept == null || kept === "") && dropped != null && dropped !== "") data[field] = dropped;
  }
  for (const field of ["jobBoard", "jobBoardSlug", "jobBoardPath", "remotePolicy", "pmCount", "openRoles", "researchSource", "origin", "source", "link", "fundingDate", "rateMonthly", "openPmRoles", "careersUrl"] as const) {
    if (field in data) continue;
    const kept = keep[field];
    const dropped = drop[field];
    const empty = kept == null || kept === "";
    if (empty && dropped != null && dropped !== "") data[field] = dropped as never;
  }
  data.notes = joinNotes(keep.notes, drop.notes);
  data.aliases = aliasList(keep, drop);
  data.gmailThreadIds = unionJson(keep.gmailThreadIds, drop.gmailThreadIds);
  data.furthestStep = forwardStep(keep.furthestStep, drop.furthestStep);
  return data;
}

function joinNotes(keep: string | null, drop: string | null): string | null {
  const left = keep?.trim() ?? "";
  const right = drop?.trim() ?? "";
  if (!left) return right || null;
  if (!right || left === right || left.includes(right)) return left;
  return `${left}\n\n---\n\n${right}`;
}

function aliasList(keep: RowRecord, drop: RowRecord): string {
  const values = new Set([...parseAliases(keep.aliases), ...parseAliases(drop.aliases)]);
  for (const value of [drop.name, drop.company]) {
    const text = value?.trim();
    if (!text) continue;
    const same = [keep.name, keep.company].some((item) => item?.trim().toLowerCase() === text.toLowerCase());
    if (!same) values.add(text);
  }
  return JSON.stringify([...values]);
}

function unionJson(keep: string, drop: string): string {
  return JSON.stringify([...new Set([...parseAliases(keep), ...parseAliases(drop)])]);
}

function valueOf(record: RowRecord, field: string): string | number | Date | null {
  const value = record[field as keyof RowRecord];
  if (value == null) return null;
  if (typeof value === "string") return value.trim() ? value : null;
  if (typeof value === "number" || value instanceof Date) return value;
  return null;
}

function isMergeField(value: string): value is MergeField {
  return MERGE_FIELDS.some(([field]) => field === value);
}

function plain(value: object): Row {
  return JSON.parse(JSON.stringify(value)) as Row;
}

function revive(value: Row): Row {
  const next: Row = {};
  for (const [key, item] of Object.entries(value)) {
    next[key] = DATE_KEYS.has(key) && typeof item === "string" ? new Date(item) : item;
  }
  return next;
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
type RowRecord = ReturnType<typeof cardView<NonNullable<Awaited<ReturnType<typeof db.record.findUnique<{ where: { id: string }; include: { org: true } }>>>>>>;

async function assign(tx: Tx, model: string, id: string, recordId: string, dropCompanyId: string | null = null) {
  if (model === "companyRecord" || model === "companyPerson" || model === "roleAlert") {
    if (!dropCompanyId) return;
    if (model === "companyRecord") await tx.record.update({ where: { id }, data: { companyId: dropCompanyId } });
    else if (model === "companyPerson") await tx.person.update({ where: { id }, data: { companyId: dropCompanyId } });
    else await tx.roleAlert.update({ where: { id }, data: { companyId: dropCompanyId } });
    return;
  }
  if (model === "draft") {
    await tx.draft.update({ where: { id }, data: { recordId } });
    return;
  }
  if (model === "touch") await tx.touch.update({ where: { id }, data: { recordId } });
  else if (model === "task") await tx.task.update({ where: { id }, data: { recordId } });
  else if (model === "suggestion") await tx.suggestion.update({ where: { id }, data: { recordId } });
  else if (model === "contact") await tx.contact.update({ where: { id }, data: { recordId } });
  else if (model === "personLink") await tx.personLink.update({ where: { id }, data: { recordId } });
  else if (model === "interviewRound") await tx.interviewRound.update({ where: { id }, data: { recordId } });
  else if (model === "journeyStep") await tx.journeyStep.update({ where: { id }, data: { recordId } });
  else if (model === "jobDescription") await tx.jobDescription.update({ where: { id }, data: { recordId } });
  else if (model === "followUpDismissal") await tx.followUpDismissal.update({ where: { id }, data: { recordId } });
  else if (model === "calendarFollowUp") await tx.calendarFollowUp.update({ where: { id }, data: { recordId } });
  else if (model === "offer") await tx.offer.update({ where: { id }, data: { recordId } });
}

async function createRow(tx: Tx, model: string, data: Row) {
  if (model === "interviewRoundNumber") {
    await tx.interviewRound.update({ where: { id: String(data.id) }, data: { number: Number(data.number) } });
    return;
  }
  if (model === "journeyStepPosition") {
    await tx.journeyStep.update({ where: { id: String(data.id) }, data: { position: Number(data.position) } });
    return;
  }
  const row = data as never;
  if (model === "contact") await tx.contact.create({ data: row });
  else if (model === "personLink") await tx.personLink.create({ data: row });
  else if (model === "jobDescription") await tx.jobDescription.create({ data: row });
  else if (model === "roleAlert") await tx.roleAlert.create({ data: row });
  else if (model === "followUpDismissal") await tx.followUpDismissal.create({ data: row });
  else if (model === "calendarFollowUp") await tx.calendarFollowUp.create({ data: row });
  else if (model === "offer") await tx.offer.create({ data: row });
}
