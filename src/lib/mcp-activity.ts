import { AsyncLocalStorage } from "node:async_hooks";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import type { PrismaClient } from "@/generated/prisma/client";

const actors = new AsyncLocalStorage<{ id: string; name: string }>();
const noted = new AsyncLocalStorage<McpNotes>();

export function emptyMcpNotes(): McpNotes {
  return { draftIds: [], suggestions: [], contacts: [] };
}

export function noteMcpDraft(id: string): void {
  const notes = noted.getStore();
  if (notes && id) notes.draftIds.push(id);
}

export function noteMcpSuggestion(id: string, status: string): void {
  const notes = noted.getStore();
  if (notes && id) notes.suggestions.push({ id, status });
}

export function noteMcpContact(contact: ContactUndo): void {
  const notes = noted.getStore();
  if (notes) notes.contacts.push(contact);
}

const DATE_FIELDS = new Set(["nextStepDate", "lastTouchDate", "stageEnteredAt", "disqualifiedAt", "fundingDate"]);

const FIELD_NAMES = [
  "pipeline",
  "stage",
  "step",
  "furthestStep",
  "closedReason",
  "name",
  "company",
  "role",
  "link",
  "website",
  "companyLinkedin",
  "notes",
  "nextStep",
  "nextStepDate",
  "lastTouchDate",
  "stageEnteredAt",
  "jobPostUrl",
  "openRoles",
  "openPmRoles",
  "matchRate",
  "matchReasons",
  "matchOverride",
  "leadScore",
  "leadVerdict",
  "leadReasons",
  "leadConfidence",
  "disqualifiedAt",
  "website",
  "companyLinkedin",
  "description",
  "employees",
  "remotePolicy",
  "hq",
  "fundingRound",
  "fundingAmount",
  "fundingDate",
  "drafts",
] as const;

export type CardSnap = {
  id: string;
  fields: Record<string, string | number | boolean | null>;
  steps: { id: string; status: string; doneAt: string | null; plannedAt: string | null }[];
  touchIds: string[];
  postingIds: string[];
  postings: { id: string; matchScore: number | null; matchReasons: string }[];
  feedbackIds: string[];
  roundIds: string[];
};

export type ContactUndo = {
  id: string;
  created: boolean;
  recordId: string | null;
  firstName: string;
  lastName: string;
  position: string | null;
  connectionStatus: string | null;
  sentAt: string | null;
};

export type McpNotes = {
  draftIds: string[];
  suggestions: { id: string; status: string }[];
  contacts: ContactUndo[];
};

type UndoSide = {
  removeRoundIds?: string[];
  removeStepIds?: string[];
  removeDraftIds?: string[];
  restoreSuggestions?: { id: string; status: string }[];
  contactUndos?: ContactUndo[];
};

export type McpUndo =
  | ({ type: "delete_record"; recordId: string } & UndoSide)
  | ({
      type: "restore";
      recordId: string;
      fields: Record<string, string | number | boolean | null>;
      steps: CardSnap["steps"];
      removeTouchIds: string[];
      removePostingIds: string[];
      removeFeedbackIds: string[];
      restorePostings: CardSnap["postings"];
    } & UndoSide);

export type RestoredChange = {
  summary: string;
  recordId: string;
  restored: Record<string, string | number | boolean | null> | null;
  steps: { id: string; status: string; doneAt: string | null; plannedAt: string | null }[];
  removedTouchIds: string[];
  removedPostingIds: string[];
  removedFeedbackIds: string[];
  removedRecord: boolean;
};

export function describeUndo(summary: string, undo: McpUndo): RestoredChange {
  if (undo.type === "delete_record") {
    return {
      summary,
      recordId: undo.recordId,
      restored: null,
      steps: [],
      removedTouchIds: [],
      removedPostingIds: [],
      removedFeedbackIds: [],
      removedRecord: true,
    };
  }
  return {
    summary,
    recordId: undo.recordId,
    restored: undo.fields,
    steps: undo.steps,
    removedTouchIds: undo.removeTouchIds,
    removedPostingIds: undo.removePostingIds,
    removedFeedbackIds: undo.removeFeedbackIds,
    removedRecord: false,
  };
}

export function runWithMcpActor<T>(actor: { id: string; name: string }, run: () => Promise<T>): Promise<T> {
  return actors.run(actor, run);
}

export function undoFor(before: CardSnap | null, after: CardSnap | null): McpUndo | null {
  if (!after) return null;
  if (!before) return { type: "delete_record", recordId: after.id };
  const fields: Record<string, string | number | boolean | null> = {};
  for (const key of Object.keys(before.fields)) {
    if (before.fields[key] !== after.fields[key]) fields[key] = before.fields[key] ?? null;
  }
  const afterSteps = new Map(after.steps.map((step) => [step.id, step]));
  const steps = before.steps.filter((step) => {
    const next = afterSteps.get(step.id);
    return !next || next.status !== step.status || next.doneAt !== step.doneAt || next.plannedAt !== step.plannedAt;
  });
  const removeRoundIds = after.roundIds.filter((id) => !before.roundIds.includes(id));
  const beforeStepIds = new Set(before.steps.map((step) => step.id));
  const removeStepIds = after.steps.map((step) => step.id).filter((id) => !beforeStepIds.has(id));
  const removeTouchIds = after.touchIds.filter((id) => !before.touchIds.includes(id));
  const removePostingIds = after.postingIds.filter((id) => !before.postingIds.includes(id));
  const removeFeedbackIds = after.feedbackIds.filter((id) => !before.feedbackIds.includes(id));
  const previousPostings = new Map(before.postings.map((posting) => [posting.id, posting]));
  const restorePostings = after.postings.flatMap((posting) => {
    if (removePostingIds.includes(posting.id)) return [];
    const previous = previousPostings.get(posting.id);
    if (!previous || (previous.matchScore === posting.matchScore && previous.matchReasons === posting.matchReasons)) return [];
    return [previous];
  });
  if (
    !Object.keys(fields).length &&
    !steps.length &&
    !removeRoundIds.length &&
    !removeStepIds.length &&
    !removeTouchIds.length &&
    !removePostingIds.length &&
    !removeFeedbackIds.length &&
    !restorePostings.length
  ) {
    return null;
  }
  return { type: "restore", recordId: before.id, fields, steps, removeTouchIds, removePostingIds, removeFeedbackIds, restorePostings, removeRoundIds, removeStepIds };
}

export function withNotes(undo: McpUndo | null, recordId: string | null, notes: McpNotes): McpUndo | null {
  const side: UndoSide = {};
  if (notes.draftIds.length) side.removeDraftIds = notes.draftIds;
  if (notes.suggestions.length) side.restoreSuggestions = notes.suggestions;
  if (notes.contacts.length) side.contactUndos = notes.contacts;
  if (!Object.keys(side).length) return undo;
  if (undo) return { ...undo, ...side };
  if (!recordId) return null;
  return {
    type: "restore",
    recordId,
    fields: {},
    steps: [],
    removeTouchIds: [],
    removePostingIds: [],
    removeFeedbackIds: [],
    restorePostings: [],
    ...side,
  };
}

export async function trackMcpWrite<T>(tool: string, detail: string, recordId: string | null, run: () => Promise<T>): Promise<T> {
  return noted.run(emptyMcpNotes(), async () => {
  const actor = actors.getStore();
  const before = recordId ? await captureCard(recordId) : null;
  const result = await run();
  if (!actor) return result;
  const id = recordId ?? readId(result);
  if (!id) return result;
  const after = await captureCard(id);
  const undo = withNotes(undoFor(before, after), id, noted.getStore() ?? emptyMcpNotes());
  if (!undo) return result;
  const company = textField(after?.fields.company) || textField(after?.fields.name) || textField(before?.fields.company) || "a card";
  const moved = readMovedStage(result);
  const db = await database();
  await db.mcpActivity.create({
    data: {
      connectionId: actor.id,
      connectionName: actor.name,
      tool,
      summary: `${detail}${moved ? ` and moved the card to ${moved}` : ""} on ${company}`,
      recordId: id,
      undo: JSON.stringify(undo),
    },
  });
  return result;
  });
}

export async function listMcpActivity() {
  const db = await database();
  const rows = await db.mcpActivity.findMany({ orderBy: { createdAt: "desc" }, take: 30 });
  return rows.map((row) => ({
    id: row.id,
    summary: row.summary,
    undone: Boolean(row.undoneAt),
    createdAt: row.createdAt,
  }));
}

export async function revertMcpActivity(id: string): Promise<RestoredChange> {
  assertLocalWriteAllowed();
  const db = await database();
  const row = await db.mcpActivity.findUnique({ where: { id } });
  if (!row) throw new Error("That change was not found.");
  return applyActivity(db, row);
}

export async function undoLastChange(): Promise<RestoredChange> {
  assertLocalWriteAllowed();
  const actor = actors.getStore();
  if (!actor) throw new Error("That connection was not found.");
  const db = await database();
  const row = await db.mcpActivity.findFirst({
    where: { connectionId: actor.id, undoneAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  if (!row) throw new Error("Nothing to undo.");
  return applyActivity(db, row);
}

async function applyActivity(
  db: PrismaClient,
  row: { id: string; summary: string; undoneAt: Date | null; undo: string },
): Promise<RestoredChange> {
  if (row.undoneAt) throw new Error("That change is already undone.");
  const undo = parseUndo(row.undo);
  await applySide(undo);
  if (undo.type === "delete_record") {
    await db.record.deleteMany({ where: { id: undo.recordId } });
  } else {
    await restoreCard(undo);
  }
  await db.mcpActivity.update({ where: { id: row.id }, data: { undoneAt: new Date() } });
  return describeUndo(row.summary, undo);
}

async function captureCard(id: string): Promise<CardSnap | null> {
  const db = await database();
  const record = await db.record.findUnique({ where: { id } });
  if (!record) return null;
  const [steps, touches, postings, feedback, rounds] = await Promise.all([
    db.journeyStep.findMany({ where: { recordId: id }, select: { id: true, status: true, doneAt: true, plannedAt: true } }),
    db.touch.findMany({ where: { recordId: id }, select: { id: true } }),
    db.jobDescription.findMany({ where: { recordId: id }, select: { id: true, matchScore: true, matchReasons: true } }),
    db.leadFeedback.findMany({ where: { recordId: id }, select: { id: true } }),
    db.interviewRound.findMany({ where: { recordId: id }, select: { id: true } }),
  ]);
  const fields: Record<string, string | number | boolean | null> = {};
  for (const key of FIELD_NAMES) {
    const value = record[key];
    fields[key] = value instanceof Date ? value.toISOString() : (value ?? null);
  }
  return {
    id,
    fields,
    steps: steps.map((step) => ({ id: step.id, status: step.status, doneAt: iso(step.doneAt), plannedAt: iso(step.plannedAt) })),
    touchIds: touches.map((touch) => touch.id),
    postingIds: postings.map((posting) => posting.id),
    postings: postings.map((posting) => ({ id: posting.id, matchScore: posting.matchScore, matchReasons: posting.matchReasons })),
    feedbackIds: feedback.map((item) => item.id),
    roundIds: rounds.map((round) => round.id),
  };
}

async function applySide(undo: McpUndo): Promise<void> {
  const db = await database();
  for (const contact of undo.contactUndos ?? []) {
    if (contact.created) {
      await db.contact.deleteMany({ where: { id: contact.id } });
      continue;
    }
    await db.contact.update({
      where: { id: contact.id },
      data: {
        recordId: contact.recordId,
        firstName: contact.firstName,
        lastName: contact.lastName,
        position: contact.position,
        connectionStatus: contact.connectionStatus,
        sentAt: contact.sentAt ? new Date(contact.sentAt) : null,
      },
    });
  }
  for (const suggestion of undo.restoreSuggestions ?? []) {
    await db.suggestion.update({ where: { id: suggestion.id }, data: { status: suggestion.status } });
  }
  if (undo.removeDraftIds?.length) {
    const { deleteGmailDrafts } = await import("@/lib/gmail-sync");
    await deleteGmailDrafts(undo.removeDraftIds);
  }
  if (undo.removeRoundIds?.length) {
    const { removeSyncedRounds } = await import("@/lib/google-calendar");
    await removeSyncedRounds(undo.removeRoundIds);
  }
}

async function restoreCard(undo: Extract<McpUndo, { type: "restore" }>) {
  const db = await database();
  if (Object.keys(undo.fields).length) {
    await db.record.update({ where: { id: undo.recordId }, data: recordData(undo.fields) });
  }
  for (const step of undo.steps) {
    await db.journeyStep.update({
      where: { id: step.id },
      data: { status: step.status, doneAt: dateOrNull(step.doneAt), plannedAt: dateOrNull(step.plannedAt) },
    });
  }
  if (undo.removeStepIds?.length) await db.journeyStep.deleteMany({ where: { id: { in: undo.removeStepIds }, recordId: undo.recordId } });
  if (undo.removeTouchIds.length) await db.touch.deleteMany({ where: { id: { in: undo.removeTouchIds }, recordId: undo.recordId } });
  if (undo.removePostingIds.length) await db.jobDescription.deleteMany({ where: { id: { in: undo.removePostingIds }, recordId: undo.recordId } });
  if (undo.removeFeedbackIds.length) await db.leadFeedback.deleteMany({ where: { id: { in: undo.removeFeedbackIds }, recordId: undo.recordId } });
  for (const posting of undo.restorePostings) {
    await db.jobDescription.update({
      where: { id: posting.id },
      data: { matchScore: posting.matchScore, matchReasons: posting.matchReasons },
    });
  }
}

function recordData(fields: Record<string, string | number | boolean | null>) {
  const data: Record<string, string | number | boolean | Date | null> = {};
  for (const [key, value] of Object.entries(fields)) {
    data[key] = DATE_FIELDS.has(key) && typeof value === "string" ? new Date(value) : value;
  }
  return data;
}

function parseUndo(value: string): McpUndo {
  const parsed = JSON.parse(value) as McpUndo;
  if (!parsed || (parsed.type !== "delete_record" && parsed.type !== "restore") || !parsed.recordId) {
    throw new Error("That change cannot be undone.");
  }
  return parsed;
}

function readMovedStage(result: unknown): string | null {
  if (!result || typeof result !== "object" || !("movedStage" in result)) return null;
  const stage = (result as { movedStage?: unknown }).movedStage;
  return typeof stage === "string" && stage ? stage : null;
}

function readId(result: unknown): string | null {
  if (!result || typeof result !== "object" || !("id" in result)) return null;
  const id = result.id;
  return typeof id === "string" && id ? id : null;
}

function textField(value: string | number | boolean | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function dateOrNull(value: string | null): Date | null {
  return value ? new Date(value) : null;
}

async function database(): Promise<PrismaClient> {
  const { db } = await import("@/lib/db");
  return db;
}
