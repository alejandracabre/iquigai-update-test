"use server";

import { revalidatePath } from "next/cache";
import { costFromUsage } from "@/lib/ai-prices";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { db } from "@/lib/db";
import { linkedInTarget } from "@/lib/drafts";
import { writeFirstTouch } from "@/lib/gmail-ai";
import { isDraftKind, prepareDraft, saveDraft } from "@/lib/gmail-sync";
import { addJourneyActivity, completeJourneyStep, loadJourneyView } from "@/lib/journey-store";
import { quoteAiSpend, recordAiRun } from "@/lib/ai-spend";
import { torontoTodayInput } from "@/lib/dates";

export async function prepareGmailDraft(input: { recordId: string; kind: string; why?: string | null }) {
  if (!isDraftKind(input.kind)) throw new Error("That draft type is not available.");
  return prepareDraft({ recordId: input.recordId, kind: input.kind, why: input.why ?? null });
}

export async function saveGmailDraft(input: {
  recordId: string;
  to: string;
  subject: string;
  body: string;
  threadId: string | null;
  inReplyTo: string | null;
}) {
  const url = await saveDraft(input);
  return { url };
}

export async function prepareFirstTouch(recordId: string) {
  assertLocalWriteAllowed();
  const quote = await quoteAiSpend("first-touch", 1);
  if (quote.blocked) throw new Error(quote.blocked);
  const record = await db.record.findUnique({ where: { id: recordId } });
  if (!record) throw new Error("Record not found");
  const contact = await db.contact.findFirst({
    where: { recordId },
    orderBy: { connectedOn: "desc" },
    select: { firstName: true, lastName: true, linkedinUrl: true },
  });
  const company = record.company || record.name;
  const contactName = contact ? `${contact.firstName} ${contact.lastName}`.trim() : null;
  const written = await writeFirstTouch({ company, role: record.role, notes: record.notes, contactName });
  if (!written.text) throw new Error("The draft came back empty");
  await recordAiRun({ kind: "first-touch", items: 1, costUsd: costFromUsage(written.usage), note: company });
  await addJourneyActivity(recordId, "Note", "", `LinkedIn draft: ${written.text}`);
  const target = linkedInTarget({
    contactUrl: contact?.linkedinUrl ?? null,
    contactName,
    companyUrl: record.companyLinkedin,
    company,
  });
  revalidatePath("/");
  return { text: written.text, href: target.href, openLabel: target.label };
}

export async function logLinkedInDraft(recordId: string) {
  assertLocalWriteAllowed();
  const existing = await db.record.findUnique({ where: { id: recordId }, select: { id: true } });
  if (!existing) throw new Error("Record not found");
  const now = new Date();
  await db.touch.create({
    data: { recordId, date: now, channel: "linkedin", summary: "LinkedIn message drafted", direction: "out" },
  });
  await db.record.update({ where: { id: recordId }, data: { lastTouchDate: now } });
  revalidatePath("/");
  revalidatePath("/today");
}

export async function markNetworkingDone(recordId: string) {
  const view = await loadJourneyView(recordId);
  const step = view.steps.find((item) => item.name === "Networking" && item.status === "open");
  if (!step) throw new Error("Networking is already done.");
  await completeJourneyStep(recordId, step.position, torontoTodayInput());
}
