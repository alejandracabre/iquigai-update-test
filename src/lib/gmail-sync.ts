import { addTouch, createRecord, updateRecord } from "@/app/actions/records";
import { costFromUsage, emptyUsage, quoteFromSpend } from "@/lib/ai-prices";
import { monthSpend, recordAiRun } from "@/lib/ai-spend";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { db } from "@/lib/db";
import { createGmailDraft, deleteGmailDraft, ensureCrmLabel, gmailAddress, labelThread, listThreadIds, loadThread } from "@/lib/gmail-api";
import { classifyMail, writeMailDraft } from "@/lib/gmail-ai";
import { gmailSearchQuery, matchGmailRecord, planGmailSuggestion, plainVoice, type GmailRecord } from "@/lib/gmail-plan";
import { googleAccessToken } from "@/lib/google-auth";
import { parseAliases } from "@/lib/aliases";
import { pushInterviewOrReply } from "@/lib/push";
import { redactSecret } from "@/lib/redact";
import { plainSyncError } from "@/lib/sync-error";

const KINDS = ["reply", "follow_up", "thank_you"] as const;
export type DraftKind = (typeof KINDS)[number];

export function isDraftKind(value: string): value is DraftKind {
  return (KINDS as readonly string[]).includes(value);
}

export async function gmailSyncSize(): Promise<number> {
  const token = await googleAccessToken();
  if (!token) throw new Error("Google is not connected");
  const state = await db.syncState.findUnique({ where: { id: 1 } });
  return (await listThreadIds(token, gmailSearchQuery(state?.lastGmailSyncAt ?? null))).length;
}

export async function syncGmail(): Promise<{ created: number; read: number; cost: number }> {
  assertLocalWriteAllowed();
  const usage = emptyUsage();
  let read = 0;
  let created = 0;
  try {
    const token = await googleAccessToken();
    if (!token) throw new Error("Google is not connected");
    const me = await gmailAddress(token);
    const state = await db.syncState.findUnique({ where: { id: 1 } });
    const threadIds = await listThreadIds(token, gmailSearchQuery(state?.lastGmailSyncAt ?? null));
    const spend = await monthSpend();
    const blocked = quoteFromSpend("gmail", threadIds.length, spend.spent, spend.limit).blocked;
    if (blocked) throw new Error(blocked);
    const [records, contacts] = await Promise.all([
      db.record.findMany({
        select: { id: true, pipeline: true, stage: true, company: true, name: true, aliases: true, website: true, gmailThreadIds: true },
      }),
      db.contact.findMany({ select: { email: true, recordId: true } }),
    ]);
    const linked = new Set(records.flatMap((record) => storedIds(record.gmailThreadIds)));
    const cards: GmailRecord[] = records.map((record) => ({
      id: record.id,
      pipeline: record.pipeline === "fractional" ? "fractional" : "job",
      stage: record.stage,
      company: record.company,
      name: record.name,
      aliases: parseAliases(record.aliases),
      website: record.website,
    }));
    let alerts = 0;
    for (const threadId of threadIds) {
      if (linked.has(threadId)) continue;
      const seen = await db.suggestion.findFirst({ where: { source: "gmail", sourceThreadId: threadId }, select: { id: true } });
      if (seen) continue;
      const thread = await loadThread(token, threadId, me);
      if (!thread || thread.own) continue;
      read += 1;
      const classified = await classifyMail(thread, usage);
      const match = matchGmailRecord(
        { fromEmail: thread.fromEmail, text: `${thread.fromName}\n${thread.subject}\n${thread.snippet}\n${classified.company ?? ""}` },
        cards,
        contacts,
      );
      const planned = planGmailSuggestion(thread, classified, match);
      if (!planned) continue;
      try {
        const suggestion = await db.suggestion.create({
          data: {
            kind: planned.kind,
            recordId: planned.recordId,
            source: "gmail",
            sourceThreadId: thread.id,
            sourceSubject: thread.subject,
            sourceDate: new Date(thread.date),
            payload: JSON.stringify(planned.payload),
          },
        });
        if (planned.kind === "new_lead") {
          const { scoreNewSuggestion } = await import("@/lib/lead-score-store");
          await scoreNewSuggestion(suggestion.id).catch(() => undefined);
        }
      } catch {
        continue;
      }
      created += 1;
      if (planned.kind === "add_interview_round" || (planned.kind === "log_touch" && classified.category === "reply")) alerts += 1;
    }
    await rememberGmail({ read, created, error: null });
    const cost = costFromUsage(usage);
    if (read > 0) await recordAiRun({ kind: "gmail", items: read, costUsd: cost });
    if (alerts > 0) {
      const body = alerts === 1 ? "1 interview or reply is waiting" : `${alerts} interviews or replies are waiting`;
      await pushInterviewOrReply(body, "/crm/inbox").catch(() => 0);
    }
    return { created, read, cost };
  } catch (error) {
    const raw = error instanceof Error ? error.message : "";
    const message = redactSecret(raw.includes("monthly limit") ? raw : plainSyncError(error));
    await rememberGmail({ read, created, error: message }).catch(() => undefined);
    const cost = costFromUsage(usage);
    if (read > 0) await recordAiRun({ kind: "gmail", items: read, costUsd: cost }).catch(() => undefined);
    throw new Error(message);
  }
}

async function rememberGmail(input: { read: number; created: number; error: string | null }) {
  await db.syncState.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      lastGmailSyncAt: input.error ? undefined : new Date(),
      lastGmailRead: input.read,
      lastGmailCreated: input.created,
      lastGmailError: input.error,
      lastGmailErrorAt: input.error ? new Date() : null,
    },
    update: {
      lastGmailSyncAt: input.error ? undefined : new Date(),
      lastGmailRead: input.read,
      lastGmailCreated: input.created,
      lastGmailError: input.error,
      lastGmailErrorAt: input.error ? new Date() : null,
    },
  });
}

export async function attachThreadLabel(recordId: string, threadId: string | null): Promise<void> {
  if (!threadId) return;
  const record = await db.record.findUnique({ where: { id: recordId }, select: { gmailThreadIds: true } });
  if (!record) return;
  const ids = storedIds(record.gmailThreadIds);
  if (!ids.includes(threadId)) {
    ids.push(threadId);
    await db.record.update({ where: { id: recordId }, data: { gmailThreadIds: JSON.stringify(ids) } });
  }
  const token = await googleAccessToken();
  if (!token) return;
  const labelId = await ensureCrmLabel(token);
  if (!labelId) return;
  await labelThread(token, threadId, labelId);
}

export async function prepareDraft(input: { recordId: string; kind: DraftKind; why?: string | null }): Promise<{
  text: string;
  to: string;
  subject: string;
  threadId: string | null;
  inReplyTo: string | null;
}> {
  const record = await db.record.findUnique({ where: { id: input.recordId } });
  if (!record) throw new Error("Record not found");
  const company = record.company || record.name;
  const threadId = storedIds(record.gmailThreadIds)[0] ?? null;
  let excerpt: string | null = null;
  let to = "";
  let subject = company;
  let inReplyTo: string | null = null;
  const token = await googleAccessToken({ refresh: false });
  if (token && threadId) {
    const me = await gmailAddress(token);
    const thread = await loadThread(token, threadId, me);
    if (thread && !thread.own) {
      excerpt = thread.body || thread.quote;
      to = thread.replyTo;
      subject = thread.subject.toLowerCase().startsWith("re:") ? thread.subject : `Re: ${thread.subject}`;
      inReplyTo = thread.messageId;
    }
  }
  const text = await writeMailDraft({
    kind: input.kind,
    company,
    role: record.role,
    notes: record.notes,
    why: input.why ?? null,
    excerpt,
  });
  if (!text) throw new Error("The draft came back empty");
  return { text, to, subject, threadId, inReplyTo };
}

export async function saveDraft(input: {
  recordId: string;
  to: string;
  subject: string;
  body: string;
  threadId: string | null;
  inReplyTo: string | null;
}): Promise<string> {
  const body = plainVoice(input.body);
  if (!body) throw new Error("Write the draft before saving it");
  let token = await googleAccessToken({ refresh: false });
  if (!token) {
    assertLocalWriteAllowed();
    token = await googleAccessToken();
  }
  if (!token) throw new Error("Connect Google before saving a draft");
  const from = await gmailAddress(token);
  const saved = await createGmailDraft(token, {
    from,
    to: input.to.trim(),
    subject: input.subject.trim() || "Hello",
    body,
    threadId: input.threadId,
    inReplyTo: input.inReplyTo,
  });
  return saved.url;
}

export async function saveGmailDraft(input: {
  recordId: string;
  to: string;
  subject: string;
  body: string;
}): Promise<{ url: string; draftId: string }> {
  const saved = await openDraft(input);
  return { url: saved.url, draftId: saved.draftId };
}

async function openDraft(input: { to: string; subject: string; body: string }): Promise<{ url: string; draftId: string }> {
  const body = plainVoice(input.body);
  if (!body) throw new Error("Write the draft before saving it");
  let token = await googleAccessToken({ refresh: false });
  if (!token) {
    assertLocalWriteAllowed();
    token = await googleAccessToken();
  }
  if (!token) throw new Error("Connect Google before saving a draft");
  const from = await gmailAddress(token);
  return createGmailDraft(token, {
    from,
    to: input.to.trim(),
    subject: input.subject.trim() || "Hello",
    body,
    threadId: null,
    inReplyTo: null,
  });
}

export async function deleteGmailDrafts(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const token = await googleAccessToken();
  if (!token) return;
  for (const id of ids) {
    await deleteGmailDraft(token, id).catch(() => undefined);
  }
}

export async function createLeadFromSuggestion(input: {
  pipeline: "job" | "fractional";
  company: string;
  role: string;
  quote: string;
  threadId: string | null;
  sourceDate: Date | null;
  keptScore?: { leadScore: number | null; leadVerdict: string | null; leadReasons: string; leadConfidence: string | null } | null;
}): Promise<string> {
  const company = input.company.trim();
  if (!company) throw new Error("Add a company name");
  const record = await createRecord(
    {
      pipeline: input.pipeline,
      stage: "Lead",
      name: company,
      company,
      role: input.role.trim() || null,
      source: "gmail",
      notes: input.quote.trim() || null,
      gmailThreadIds: input.threadId ? [input.threadId] : [],
      firstContactDate: input.sourceDate ?? undefined,
    },
    input.keptScore ? { skipLeadScore: true } : undefined,
  );
  if (input.keptScore) {
    await db.record.update({ where: { id: record.id }, data: input.keptScore });
  }
  if (input.pipeline === "job") await updateRecord({ id: record.id, origin: "recruiter" });
  if (input.threadId) await attachThreadLabel(record.id, input.threadId).catch(() => undefined);
  return record.id;
}

export async function logMailTouch(input: { recordId: string; summary: string; date: Date | null; threadId: string | null }): Promise<void> {
  await addTouch({
    recordId: input.recordId,
    date: input.date ?? new Date(),
    channel: "email",
    summary: input.summary.trim() || "Email reply",
    direction: "in",
  });
  if (input.threadId) await attachThreadLabel(input.recordId, input.threadId).catch(() => undefined);
}

export function storedIds(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.length > 0);
  } catch {
    return [];
  }
}
