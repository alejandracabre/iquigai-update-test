"use server";

import { revalidatePath } from "next/cache";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { cardView } from "@/lib/company-store";
import { db } from "@/lib/db";
import { createLeadFromSuggestion } from "@/lib/gmail-sync";
import { disqualifiedRows, type DisqualifiedRow } from "@/lib/disqualified-list";
import { cleanReasons, leadSnapshot } from "@/lib/lead-quality";
import { carriedLeadScore } from "@/lib/lead-score";

type LeadSource = "manual" | "gmail" | "agent" | "funding research" | "discover";

export async function saveLeadVerdict(input: {
  recordId: string;
  verdict: "good" | "bad";
  reasons: string[];
  note: string;
  source: LeadSource;
}): Promise<{ feedbackId: string }> {
  assertLocalWriteAllowed();
  if (input.verdict !== "good" && input.verdict !== "bad") throw new Error("Choose good or disqualify.");
  const record = await db.record.findUnique({ where: { id: input.recordId }, include: { org: true } }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("Record not found");
  if (record.stage !== "Lead") throw new Error("Only a Lead can be marked this way.");
  const reasons = cleanReasons(record.pipeline, input.verdict, input.reasons);
  const note = input.note.trim() || null;
  const feedback = await db.leadFeedback.create({
    data: {
      recordId: record.id,
      pipeline: record.pipeline,
      verdict: input.verdict,
      reasons: JSON.stringify(reasons),
      note,
      source: input.source,
      snapshot: leadSnapshot(record),
      agentGuess: record.leadVerdict === "good" || record.leadVerdict === "bad" || record.leadVerdict === "unsure" ? record.leadVerdict : null,
    },
  });
  if (input.verdict === "bad") {
    await db.record.update({ where: { id: record.id }, data: { disqualifiedAt: new Date() } });
  }
  revalidatePath("/");
  revalidatePath("/inbox");
  revalidatePath("/performance");
  return { feedbackId: feedback.id };
}

export async function undoLeadVerdict(feedbackId: string): Promise<void> {
  assertLocalWriteAllowed();
  const feedback = await db.leadFeedback.findUnique({ where: { id: feedbackId } });
  if (!feedback) throw new Error("That verdict is already undone.");
  await db.$transaction(async (tx) => {
    if (feedback.verdict === "bad") {
      await tx.record.update({ where: { id: feedback.recordId }, data: { disqualifiedAt: null } });
    }
    await tx.leadFeedback.delete({ where: { id: feedback.id } });
  });
  revalidatePath("/");
  revalidatePath("/inbox");
  revalidatePath("/performance");
}

export async function loadDisqualifiedLeads(pipeline: string): Promise<DisqualifiedRow[]> {
  const scoped = pipeline === "job" || pipeline === "fractional";
  const records = await db.record.findMany({
    where: { disqualifiedAt: { not: null }, ...(scoped ? { pipeline } : {}) },
    select: { id: true, pipeline: true, name: true, role: true, disqualifiedAt: true , org: true },
  }).then((rows) => rows.map(cardView));
  const feedback = records.length
    ? await db.leadFeedback.findMany({
        where: { recordId: { in: records.map((record) => record.id) }, verdict: "bad" },
        select: { recordId: true, verdict: true, reasons: true, source: true, createdAt: true },
      })
    : [];
  return disqualifiedRows(
    records.map((record) => ({ ...record, disqualifiedAt: record.disqualifiedAt?.toISOString() ?? null })),
    feedback.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    scoped ? pipeline : "all",
  );
}

export async function restoreLead(recordId: string): Promise<void> {
  assertLocalWriteAllowed();
  const record = await db.record.findUnique({ where: { id: recordId }, select: { id: true, disqualifiedAt: true } });
  if (!record?.disqualifiedAt) throw new Error("That lead is already on the board.");
  await db.record.update({ where: { id: record.id }, data: { disqualifiedAt: null } });
  revalidatePath("/");
  revalidatePath("/performance");
}

export async function verdictOnSuggestion(input: {
  suggestionId: string;
  pipeline: "job" | "fractional";
  company: string;
  role: string;
  verdict: "good" | "bad";
  reasons: string[];
  note: string;
}): Promise<{ feedbackId: string }> {
  assertLocalWriteAllowed();
  const suggestion = await db.suggestion.findUnique({ where: { id: input.suggestionId } });
  if (!suggestion || suggestion.status !== "pending" || suggestion.kind !== "new_lead") {
    throw new Error("That suggestion is no longer waiting.");
  }
  let quote = "";
  try {
    const payload = JSON.parse(suggestion.payload) as { quote?: unknown };
    quote = typeof payload.quote === "string" ? payload.quote : "";
  } catch {
    quote = "";
  }
  const recordId = await createLeadFromSuggestion({
    pipeline: input.pipeline,
    company: input.company.trim(),
    role: input.role.trim(),
    quote,
    threadId: suggestion.sourceThreadId,
    sourceDate: suggestion.sourceDate,
    keptScore: carriedLeadScore(
      suggestion,
      { company: quoteCompany(suggestion.payload), role: quoteRole(suggestion.payload) },
      { company: input.company, role: input.role },
    ),
  });
  try {
    const saved = await saveLeadVerdict({
      recordId,
      verdict: input.verdict,
      reasons: input.reasons,
      note: input.note,
      source: suggestion.source === "gmail" ? "gmail" : "manual",
    });
    await db.suggestion.update({ where: { id: suggestion.id }, data: { status: "accepted", recordId } });
    return saved;
  } catch (error) {
    await db.record.delete({ where: { id: recordId } }).catch(() => undefined);
    throw error;
  }
}

function quoteField(raw: string, key: "company" | "role"): string {
  try {
    const payload = JSON.parse(raw) as Record<string, unknown>;
    return typeof payload[key] === "string" ? payload[key] : "";
  } catch {
    return "";
  }
}

function quoteCompany(raw: string): string {
  return quoteField(raw, "company");
}

function quoteRole(raw: string): string {
  return quoteField(raw, "role");
}
