"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { addInterviewRound, moveStage } from "@/app/actions/records";
import { INTERVIEW_ROUND_TYPES } from "@/lib/constants";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { torontoNoon } from "@/lib/dates";
import { db } from "@/lib/db";
import { attachThreadLabel, createLeadFromSuggestion, logMailTouch } from "@/lib/gmail-sync";
import { carriedLeadScore } from "@/lib/lead-score";

const acceptSchema = z.object({
  id: z.string().min(1),
  type: z.enum(INTERVIEW_ROUND_TYPES),
  interviewer: z.string().trim().max(120).optional(),
});

export async function acceptInterviewSuggestion(input: z.input<typeof acceptSchema>) {
  assertLocalWriteAllowed();
  const data = acceptSchema.parse(input);
  const suggestion = await db.suggestion.findUnique({ where: { id: data.id } });
  if (!suggestion || suggestion.status !== "pending" || suggestion.kind !== "add_interview_round") {
    throw new Error("That suggestion is no longer waiting.");
  }
  const payload = payloadOf(suggestion.payload);
  const recordId = typeof payload.recordId === "string" ? payload.recordId : "";
  if (!recordId) throw new Error("That suggestion has no company.");
  const date = eventDate(payload.start);
  if (!date) throw new Error("That event has no date.");
  const rounds = await db.interviewRound.findMany({ where: { recordId }, select: { number: true } });
  const number = Math.max(0, ...rounds.map((round) => round.number)) + 1;
  await addInterviewRound({
    recordId,
    number,
    type: data.type,
    date,
    interviewer: data.interviewer || null,
    status: "scheduled",
  });
  if (typeof payload.threadId === "string" || suggestion.source === "gmail") {
    await attachThreadLabel(recordId, suggestion.sourceThreadId).catch(() => undefined);
  }
  await db.suggestion.update({ where: { id: suggestion.id }, data: { status: "accepted" } });
  revalidatePath("/inbox");
  revalidatePath("/");
  revalidatePath("/today");
}

const leadSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("new_lead"),
  pipeline: z.enum(["job", "fractional"]),
  company: z.string().trim().min(1).max(160),
  role: z.string().trim().max(160),
});

const moveSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("move_card"),
  closedReason: z.string().trim().min(1).max(80),
});

const touchSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("log_touch"),
  summary: z.string().trim().min(1).max(180),
});

export async function acceptSuggestion(input: unknown): Promise<{ recordId: string | null }> {
  const kind = input && typeof input === "object" && "kind" in input ? input.kind : "";
  if (kind === "add_interview_round") {
    const parsed = acceptSchema.parse(input);
    await acceptInterviewSuggestion(parsed);
    const suggestion = await db.suggestion.findUnique({ where: { id: parsed.id }, select: { recordId: true, payload: true } });
    const payload = payloadOf(suggestion?.payload ?? "");
    return { recordId: suggestion?.recordId || text(payload.recordId) || null };
  }
  assertLocalWriteAllowed();
  let recordId: string | null = null;
  if (kind === "new_lead") {
    const data = leadSchema.parse(input);
    const suggestion = await pending(data.id, "new_lead");
    const payload = payloadOf(suggestion.payload);
    recordId = await createLeadFromSuggestion({
      pipeline: data.pipeline,
      company: data.company,
      role: data.role,
      quote: text(payload.quote),
      threadId: suggestion.sourceThreadId,
      sourceDate: suggestion.sourceDate,
      keptScore: carriedLeadScore(suggestion, { company: text(payload.company), role: text(payload.role) }, { company: data.company, role: data.role }),
    });
    await db.suggestion.update({ where: { id: suggestion.id }, data: { status: "accepted" } });
  } else if (kind === "move_card") {
    const data = moveSchema.parse(input);
    const suggestion = await pending(data.id, "move_card");
    const payload = payloadOf(suggestion.payload);
    recordId = suggestion.recordId || text(payload.recordId);
    const stage = text(payload.stage);
    if (!recordId || !stage) throw new Error("That suggestion has no card.");
    await moveStage({ id: recordId, stage, closedReason: data.closedReason, note: text(payload.quote) || null });
    await attachThreadLabel(recordId, suggestion.sourceThreadId).catch(() => undefined);
    await db.suggestion.update({ where: { id: suggestion.id }, data: { status: "accepted" } });
  } else if (kind === "log_touch") {
    const data = touchSchema.parse(input);
    const suggestion = await pending(data.id, "log_touch");
    recordId = suggestion.recordId || text(payloadOf(suggestion.payload).recordId);
    if (!recordId) throw new Error("That suggestion has no card.");
    await logMailTouch({
      recordId,
      summary: data.summary,
      date: suggestion.sourceDate,
      threadId: suggestion.sourceThreadId,
    });
    await db.suggestion.update({ where: { id: suggestion.id }, data: { status: "accepted" } });
  } else {
    throw new Error("That suggestion is no longer waiting.");
  }
  revalidatePath("/inbox");
  revalidatePath("/");
  revalidatePath("/today");
  return { recordId };
}

export async function dismissSuggestion(id: string) {
  assertLocalWriteAllowed();
  if (!id) throw new Error("That suggestion is no longer waiting.");
  await db.suggestion.update({ where: { id }, data: { status: "dismissed" } });
  revalidatePath("/inbox");
}

async function pending(id: string, kind: string) {
  const suggestion = await db.suggestion.findUnique({ where: { id } });
  if (!suggestion || suggestion.status !== "pending" || suggestion.kind !== kind) {
    throw new Error("That suggestion is no longer waiting.");
  }
  return suggestion;
}

function payloadOf(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function eventDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return torontoNoon(value);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
