import { createRecord, addInterviewRound as saveInterviewRound, addTouch, moveStage, setNextSteps } from "@/app/actions/records";
import { saveLeadVerdict } from "@/app/actions/lead-quality";
import { acceptSuggestion as acceptInboxSuggestion } from "@/app/actions/suggestions";
import { INTERVIEW_ROUND_TYPES } from "@/lib/constants";
import { loadGeneralSettings } from "@/lib/general-settings";
import { loadPipelineSettings, payloadUsesFractional } from "@/lib/pipeline-settings";
import { assertLocalWriteAllowed, backgroundWrite } from "@/lib/database-host";
import { torontoNoon, torontoTodayInput } from "@/lib/dates";
import { db } from "@/lib/db";
import { loadDue } from "@/lib/due";
import { saveGmailDraft } from "@/lib/gmail-sync";
import { currentMcpActorName, noteMcpAppDraft, noteMcpDraft, noteMcpPerson, noteMcpSuggestion, trackMcpWrite, undoLastChange, type PersonBefore } from "@/lib/mcp-activity";
import { fullName, linkedInProfileUrl, relationshipOf, splitPersonName } from "@/lib/people";
import { getPerson, linkPerson, listPeople } from "@/lib/people-store";
import { closeJourney, completeJourneyStep, focusJourneyStep, loadJourneyView } from "@/lib/journey-store";
import { loadLeadRules } from "@/lib/lead-rules-store";
import { parseAliases } from "@/lib/aliases";
import {
  AUTH_CODE_TTL_MS,
  hashSecret,
  newSecret,
  pkceMatches,
  publishedClientAllowed,
  publishedRedirectOk,
  tokenExpiresAt,
  TOKEN_TTL_SECONDS,
} from "@/lib/mcp-auth";
import { planCreateRecord, type CreateCard } from "@/lib/mcp-create";
import { enrichmentView, enrichUpdates, missingEnrichFields, type EnrichColumn } from "@/lib/mcp-fill";
import { cardView, resolveCompanyId, updateCard } from "@/lib/company-store";
import { addContactPatch, companyOnLink, planContactUpdate, type CompanyRef } from "@/lib/contact-fixes";
import { suggestRole } from "@/lib/contact-roles";
import { readAnswers, readList } from "@/lib/lead-score-panel";
import { writeLeadScore } from "@/lib/lead-score-store";
import { jobDescriptionText } from "@/lib/match";
import { KIND_TO_TYPE, SAVE_DRAFT_KINDS, type SaveDraftKind } from "@/lib/draft-types";
import { CONTACT_STATUSES, instructionsText, toolModes, WRITE_TOOLS, type McpAccess, type McpDeps, type UpdateContactInput } from "@/lib/mcp-tools";
import { fractionalKpis, jobKpis, type MetricRecord } from "@/lib/metrics";
import type { CloseOutcome } from "@/lib/card-journey";

const CARD_SELECT = {
  id: true,
  pipeline: true,
  stage: true,
  step: true,
  name: true,
  companyId: true,
  org: true,
  role: true,
  nextStep: true,
  nextStepDate: true,
  lastTouchDate: true,
  link: true,
  notes: true,
  leadScore: true,
  leadVerdict: true,
  leadReasons: true,
  leadScoredAt: true,
  leadScoredBy: true,
  leadScorePipeline: true,
  leadQuestions: true,
  leadAnswers: true,
  disqualifiedAt: true,
} as const;

export async function mcpDependencies(): Promise<McpDeps> {
  return {
    searchRecords,
    getRecord,
    listMissingFields,
    listDue: listDueCards,
    listSuggestions,
    getMetrics,
    getLeadPreferences: async () => loadLeadRules(),
    getAntiCv,
    searchPeople: searchPeopleTool,
    getPerson: getPersonTool,
    linkPersonToCard: linkPersonToCardTool,
    instructions: async () => {
      const [general, settings] = await Promise.all([loadGeneralSettings(), loadPipelineSettings()]);
      return instructionsText(general.name, settings.fractional, general.ownerName, settings.job, settings.secondEnabled);
    },
    pipelineSettings: loadPipelineSettings,
    createRecord: createCard,
    addRole,
    updateStage: changeStage,
    updateJourney,
    logTouch,
    setNextStep,
    giveLeadFeedback,
    setMatchScore,
    undoLastChange,
    saveGmailDraft: createDraft,
    addInterviewRound,
    acceptSuggestion,
    addContact,
    updateContactStatus,
    updateContact,
    enrichRecord,
    saveDraft,
    setLeadScore,
  };
}

export async function connectionForToken(token: string): Promise<{ id: string; name: string; access: McpAccess; toolAccess: string } | null> {
  const tokenHash = await hashSecret(token);
  const row = await db.mcpConnection.findUnique({ where: { tokenHash } });
  if (!row || row.revokedAt || row.expiresAt.getTime() <= Date.now()) return null;
  return { id: row.id, name: row.name, access: row.access === "write" ? "write" : "read", toolAccess: row.toolAccess };
}

export async function markConnectionUsed(id: string): Promise<void> {
  await backgroundWrite(() => db.mcpConnection.update({ where: { id }, data: { lastUsedAt: new Date() } })).catch(() => undefined);
}

export async function listMcpConnections() {
  const rows = await db.mcpConnection.findMany({ orderBy: { createdAt: "desc" } });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    access: row.access === "write" ? ("write" as const) : ("read" as const),
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    toolAccess: row.toolAccess,
  }));
}

export async function createBearerConnection(name: string): Promise<{ token: string }> {
  assertLocalWriteAllowed();
  const token = newSecret("crm_");
  await db.mcpConnection.create({
    data: {
      name: name.trim().slice(0, 80) || "Bearer token",
      tokenHash: await hashSecret(token),
      access: "read",
      expiresAt: tokenExpiresAt(),
    },
  });
  return { token };
}

export async function setConnectionToolMode(id: string, tool: string, mode: "allow" | "ask"): Promise<void> {
  assertLocalWriteAllowed();
  if (!(WRITE_TOOLS as readonly string[]).includes(tool)) throw new Error("That tool is not a write.");
  if (tool === "undo_last_change") return;
  const row = await db.mcpConnection.findUnique({ where: { id }, select: { toolAccess: true } });
  if (!row) throw new Error("That connection was not found.");
  const modes = toolModes(row.toolAccess);
  modes[tool as (typeof WRITE_TOOLS)[number]] = mode;
  await db.mcpConnection.update({ where: { id }, data: { toolAccess: JSON.stringify(modes) } });
}

export async function setConnectionAccess(id: string, access: McpAccess): Promise<void> {
  assertLocalWriteAllowed();
  await db.mcpConnection.update({ where: { id }, data: { access } });
}

export async function revokeConnection(id: string): Promise<void> {
  assertLocalWriteAllowed();
  await db.mcpConnection.update({ where: { id }, data: { revokedAt: new Date() } });
}

export async function registerOauthClient(name: string, redirectUris: string[]): Promise<string> {
  const clientId = newSecret("crm_client_");
  await db.mcpClient.create({
    data: { clientId, name, redirectUris: JSON.stringify(redirectUris) },
  });
  return clientId;
}

export async function clientForAuthorize(clientId: string, redirectUri: string): Promise<{ name: string } | null> {
  const stored = await db.mcpClient.findUnique({ where: { clientId } });
  if (stored) {
    const uris = parseStringList(stored.redirectUris);
    return uris.includes(redirectUri) ? { name: stored.name } : null;
  }
  if (!publishedClientAllowed(clientId)) return null;
  const response = await fetch(clientId, { redirect: "manual", signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!response || response.status !== 200) return null;
  const document = await response.json().catch(() => null);
  return publishedRedirectOk(document, clientId, redirectUri);
}

export async function saveAuthCode(input: { clientId: string; clientName: string; redirectUri: string; codeChallenge: string }): Promise<string> {
  const code = newSecret("crm_code_");
  await db.mcpAuthCode.create({
    data: {
      codeHash: await hashSecret(code),
      clientId: input.clientId,
      clientName: input.clientName,
      redirectUri: input.redirectUri,
      codeChallenge: input.codeChallenge,
      expiresAt: new Date(Date.now() + AUTH_CODE_TTL_MS),
    },
  });
  return code;
}

export async function exchangeAuthCode(input: {
  code: string;
  clientId: string;
  redirectUri: string;
  verifier: string;
}): Promise<{ token: string; expiresIn: number } | { error: string }> {
  const codeHash = await hashSecret(input.code);
  const row = await db.mcpAuthCode.findUnique({ where: { codeHash } });
  if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) return { error: "invalid_grant" };
  if (row.clientId !== input.clientId || row.redirectUri !== input.redirectUri) return { error: "invalid_grant" };
  if (!(await pkceMatches(input.verifier, row.codeChallenge))) return { error: "invalid_grant" };
  const burned = await db.mcpAuthCode.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (burned.count !== 1) return { error: "invalid_grant" };
  assertLocalWriteAllowed();
  const token = newSecret("crm_");
  await db.mcpConnection.create({
    data: {
      name: row.clientName,
      tokenHash: await hashSecret(token),
      access: "read",
      expiresAt: tokenExpiresAt(),
      clientId: row.clientId,
    },
  });
  return { token, expiresIn: TOKEN_TTL_SECONDS };
}

async function searchRecords(query: string, pipeline: string | null) {
  const settings = await loadPipelineSettings();
  if (!settings.secondEnabled && pipeline === "fractional") return [];
  const rows = await db.record.findMany({
    where: {
      ...(pipeline === "job" || pipeline === "fractional" ? { pipeline } : {}),
      ...(!settings.secondEnabled && pipeline !== "job" ? { pipeline: { not: "fractional" } } : {}),
      OR: [
        { org: { name: { contains: query, mode: "insensitive" } } },
        { org: { aliases: { contains: query, mode: "insensitive" } } },
        { name: { contains: query, mode: "insensitive" } },
        { role: { contains: query, mode: "insensitive" } },
      ],
    },
    select: CARD_SELECT,
    orderBy: { updatedAt: "desc" },
    take: 20,
  });
  return rows.map((row) => publicCard(cardView(row), settings));
}

async function getRecord(id: string) {
  const [row, settings] = await Promise.all([
    db.record.findUnique({ where: { id }, select: CARD_SELECT }).then((found) => (found ? cardView(found) : null)),
    loadPipelineSettings(),
  ]);
  if (!row) throw new Error("Record not found");
  const sharedBy = await db.record.count({ where: { companyId: row.companyId } });
  if (!settings.secondEnabled && row.pipeline === "fractional") throw new Error("Record not found");
  const journey = await loadJourneyView(id).catch(() => null);
  const touches = await db.touch.findMany({
    where: { recordId: id },
    orderBy: { date: "desc" },
    take: 5,
    select: { date: true, channel: true, summary: true },
  });
  return {
    ...publicCard(row, settings),
    ...enrichmentView(row),
    companyInfo: companyInfo(row, sharedBy),
    steps: journey?.steps.map((step) => ({ position: step.position, name: step.name, status: step.status, current: step.current })) ?? [],
    touches: touches.map((touch) => ({ date: touch.date.toISOString(), channel: touch.channel, summary: touch.summary })),
    lead: {
      score: row.leadScore,
      verdict: row.leadVerdict,
      reasons: readList(row.leadReasons),
      openQuestions: readList(row.leadQuestions),
      answers: readAnswers(row.leadAnswers).map((item) => ({ question: item.question, answer: item.answer })),
      scoredAt: row.leadScoredAt?.toISOString() ?? null,
      scoredBy: row.leadScoredBy,
      scoredInPipeline: row.leadScorePipeline,
    },
  };
}

async function listMissingFields(pipeline: "job" | "fractional", stage: string) {
  const settings = await loadPipelineSettings();
  if (!settings.secondEnabled && pipeline === "fractional") return { items: [] };
  const rows = await db.record.findMany({
    where: { pipeline, stage },
    select: { id: true, name: true, pipeline: true, stage: true, org: true },
    orderBy: { org: { name: "asc" } },
    take: 50,
  });
  return {
    items: rows.map(cardView).flatMap((row) => {
      const missing = missingEnrichFields(row);
      if (!missing.length) return [];
      return [{ id: row.id, company: row.company?.trim() || row.name, pipeline: row.pipeline, stage: row.stage, missing }];
    }),
  };
}

async function listDueCards() {
  const [due, settings] = await Promise.all([loadDue(), loadPipelineSettings()]);
  return {
    overdueCount: due.overdueCount,
    items: due.items.slice(0, 50).map((item) => ({
      id: item.recordId,
      company: item.company,
      why: item.why,
      due: item.due.toISOString(),
      bucket: item.bucket,
      pipeline: item.pipeline,
      pipelineName: item.pipeline === "fractional" ? settings.fractional : settings.job,
    })),
  };
}

async function listSuggestions() {
  const [rows, settings] = await Promise.all([
    db.suggestion.findMany({
      where: { status: "pending" },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, kind: true, recordId: true, source: true, sourceSubject: true, payload: true, createdAt: true, leadScore: true, leadVerdict: true },
    }),
    loadPipelineSettings(),
  ]);
  return rows
    .filter((row) => settings.secondEnabled || !payloadUsesFractional(row.payload))
    .map((row) => ({
      id: row.id,
      kind: row.kind,
      recordId: row.recordId,
      source: row.source,
      sourceSubject: row.sourceSubject,
      createdAt: row.createdAt.toISOString(),
      leadScore: row.leadScore,
      leadVerdict: row.leadVerdict,
    }));
}

async function getMetrics() {
  const now = new Date();
  const settings = await loadPipelineSettings();
  const records = await db.record.findMany({
    where: settings.secondEnabled ? undefined : { pipeline: { not: "fractional" } },
    select: {
      id: true,
      pipeline: true,
      stage: true,
      step: true,
      furthestStep: true,
      closedReason: true,
      origin: true,
      name: true,
      org: true,
      firstContactDate: true,
      lastTouchDate: true,
      createdAt: true,
      disqualifiedAt: true,
      touches: { select: { date: true, channel: true, summary: true } },
      interviewRounds: { select: { date: true, number: true, type: true } },
      personLinks: { select: { outreachAt: true } },
    },
  });
  const metrics: MetricRecord[] = records.map(cardView).map((record) => ({
    id: record.id,
    pipeline: record.pipeline,
    stage: record.stage,
    step: record.step,
    furthestStep: record.furthestStep,
    closedReason: record.closedReason,
    origin: record.origin,
    name: record.name,
    company: record.company,
    aliases: parseAliases(record.aliases),
    firstContactDate: record.firstContactDate?.toISOString() ?? null,
    lastTouchDate: record.lastTouchDate?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    touches: record.touches.map((touch) => ({ date: touch.date.toISOString(), channel: touch.channel, summary: touch.summary })),
    rounds: record.interviewRounds.map((round) => ({ date: round.date?.toISOString() ?? null, number: round.number, type: round.type })),
    outreach: record.personLinks.map((link) => link.outreachAt?.toISOString()).filter((date): date is string => Boolean(date)),
    disqualifiedAt: record.disqualifiedAt?.toISOString() ?? null,
  }));
  const byStage: Record<string, Record<string, number>> = { job: {}, fractional: {} };
  for (const record of records) {
    const bucket = byStage[record.pipeline] ?? (byStage[record.pipeline] = {});
    bucket[record.stage] = (bucket[record.stage] ?? 0) + 1;
  }
  return { job: jobKpis(metrics, "all", now), fractional: fractionalKpis(metrics, "all", now), byStage };
}

async function getAntiCv() {
  const cv = await db.masterCv.findUnique({ where: { id: 1 }, select: { text: true, updatedAt: true } });
  return { source: "Master CV", text: cv?.text ?? "", updatedAt: cv?.updatedAt.toISOString() ?? null };
}

async function createCard(input: {
  pipeline: "job" | "fractional";
  company: string;
  role: string | null;
  stage: string | null;
  link: string | null;
  notes: string | null;
  website: string | null;
  linkedin: string | null;
  forceNew: boolean;
}) {
  assertLocalWriteAllowed();
  const settings = await loadPipelineSettings();
  if (!settings.secondEnabled && input.pipeline === "fractional") throw new Error("The second pipeline is off.");
  const plan = planCreateRecord(
    { forceNew: input.forceNew, company: input.company, website: input.website, linkedin: input.linkedin },
    await createCards(),
  );
  if (plan.action === "match_closed") {
    const card = plan.card;
    return {
      result: "closed card",
      id: card.id,
      company: card.company?.trim() || card.name,
      stage: card.stage,
      closeReason: card.closedReason || (card.disqualifiedAt ? "Disqualified" : null),
      date: card.disqualifiedAt || (card.stage === "Discarded" ? card.stageEnteredAt : null),
    };
  }
  if (plan.action === "match_open") {
    return trackMcpWrite("create_record", "Matched an existing card", plan.card.id, async () => {
      if (input.role && input.link) await saveRole({ id: plan.card.id, title: input.role, url: input.link });
      else if (input.link || input.role) await attachLink(plan.card.id, input.role, input.link);
      return {
        result: "matched existing card",
        id: plan.card.id,
        company: plan.card.company?.trim() || plan.card.name,
        stage: plan.card.stage,
      };
    });
  }
  return trackMcpWrite("create_record", "Created a card", null, async () => {
  const record = await createRecord({
    pipeline: input.pipeline,
    stage: input.stage || "Lead",
    name: input.company,
    company: input.company,
    role: input.role,
    link: input.link,
    notes: input.notes,
  });
  if (input.website || input.linkedin) {
    await updateCard(record.id, {
      ...(input.website ? { website: input.website } : {}),
      ...(input.linkedin ? { companyLinkedin: input.linkedin } : {}),
    });
  }
  if (input.role && input.link) await saveRole({ id: record.id, title: input.role, url: input.link });
  return { id: record.id, company: record.company, stage: record.stage };
  });
}

async function addRole(input: { id: string; title: string; url: string }) {
  return trackMcpWrite("add_role", `Added ${input.title}`, input.id, () => saveRole(input));
}

async function saveRole(input: { id: string; title: string; url: string }) {
  assertLocalWriteAllowed();
  const record = await db.record.findUnique({
    where: { id: input.id },
    select: { id: true, org: true, name: true, role: true, jobPostUrl: true, link: true },
  }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("Record not found");
  await db.jobDescription.upsert({
    where: { recordId_url: { recordId: record.id, url: input.url } },
    create: {
      recordId: record.id,
      company: record.company || record.name,
      title: input.title,
      url: input.url,
      source: "mcp",
      picked: true,
    },
    update: { title: input.title, picked: true },
  });
  const count = await db.jobDescription.count({ where: { recordId: record.id } });
  await updateCard(record.id, {
    openPmRoles: count,
    openRoles: String(count),
    role: record.role || input.title,
    jobPostUrl: record.jobPostUrl || input.url,
    link: record.link || input.url,
  });
  return { id: record.id, title: input.title, url: input.url };
}

async function setMatchScore(input: { id: string; score: number; reasons: string[] }) {
  return trackMcpWrite("set_match_score", `Set the match score to ${input.score}`, input.id, () => saveMatchScore(input));
}

async function saveMatchScore(input: { id: string; score: number; reasons: string[] }) {
  assertLocalWriteAllowed();
  const record = await db.record.findUnique({
    where: { id: input.id },
    select: { id: true, org: true, name: true, role: true, jobPostUrl: true, jobText: true, jobDescriptions: { select: { url: true, rawText: true } } },
  }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("Record not found");
  const reasons = JSON.stringify(input.reasons);
  // Keep the CV date and description key so the card shows "Out of date"
  // when either changes later.
  const cv = await db.masterCv.findUnique({ where: { id: 1 }, select: { text: true, updatedAt: true } });
  const jd = jobDescriptionText({ jobText: record.jobText ?? null, jobPostUrl: record.jobPostUrl ?? null, postings: record.jobDescriptions });
  await db.record.update({
    where: { id: input.id },
    data: {
      matchRate: input.score,
      matchReasons: reasons,
      matchOverride: true,
      matchedAt: new Date(),
      matchCvAt: cv?.text.trim() ? cv.updatedAt : null,
      matchJdKey: jd?.key ?? null,
    },
  });
  const posting = await db.jobDescription.findFirst({
    where: { recordId: input.id },
    orderBy: { capturedAt: "desc" },
    select: { id: true },
  });
  const jobPostUrl = record.jobPostUrl?.trim() ?? "";
  if (posting) {
    await db.jobDescription.update({ where: { id: posting.id }, data: { matchScore: input.score, matchReasons: reasons } });
  } else if (jobPostUrl) {
    await db.jobDescription.create({
      data: {
        recordId: record.id,
        company: record.company || record.name,
        title: record.role?.trim() || "Role",
        url: jobPostUrl,
        source: "mcp",
        picked: true,
        matchScore: input.score,
        matchReasons: reasons,
      },
    });
  }
  return { id: input.id, score: input.score, reasons: input.reasons };
}

async function changeStage(input: { id: string; stage: string; step: string | null; closedReason: string | null; note: string | null }) {
  return trackMcpWrite("update_stage", `Moved the card to ${input.stage}`, input.id, () => saveStage(input));
}

async function saveStage(input: { id: string; stage: string; step: string | null; closedReason: string | null; note: string | null }) {
  assertLocalWriteAllowed();
  const record = await moveStage({
    id: input.id,
    stage: input.stage,
    step: input.step,
    closedReason: input.closedReason,
    note: input.note,
  });
  return { id: record.id, stage: record.stage, step: record.step };
}

async function updateJourney(input: { id: string; step: string; action: "done" | "current" | "close"; date: string | null; outcome: string | null }) {
  assertLocalWriteAllowed();
  const view = await loadJourneyView(input.id);
  const target = view.steps.find((step) => step.name.toLowerCase() === input.step.toLowerCase() || String(step.position) === input.step);
  if (!target) throw new Error("That step was not found");
  if (input.action === "close") {
    if (target.name.toLowerCase() !== "decide") throw new Error("Close the journey at Decide.");
    return trackMcpWrite("update_journey", `Closed the journey as ${input.outcome}`, input.id, async () => {
      await closeJourney(input.id, target.position, input.outcome as CloseOutcome);
      return { id: input.id, step: target.name, action: "close" as const };
    });
  }
  if (input.action === "done") {
    return trackMcpWrite("update_journey", `Ticked ${target.name} done`, input.id, async () => {
      const patch = await completeJourneyStep(input.id, target.position, input.date || torontoTodayInput());
      return { id: input.id, step: target.name, action: "done" as const, stage: patch.stage, movedStage: patch.movedStage };
    });
  }
  const detail = target.status === "open" ? `Set ${target.name} as the current step` : `Reopened ${target.name}`;
  return trackMcpWrite("update_journey", detail, input.id, async () => {
    await focusJourneyStep(input.id, target.position, input.date);
    return { id: input.id, step: target.name, action: "current" as const };
  });
}

async function logTouch(input: { id: string; channel: string; summary: string; date: string | null; direction: "in" | "out" | null }) {
  return trackMcpWrite("log_touch", "Logged a touch", input.id, () => saveTouch(input));
}

async function saveTouch(input: { id: string; channel: string; summary: string; date: string | null; direction: "in" | "out" | null }) {
  assertLocalWriteAllowed();
  const touch = await addTouch({
    recordId: input.id,
    date: torontoNoon(input.date || torontoTodayInput()),
    channel: input.channel as "email" | "linkedin" | "call" | "meeting" | "other",
    summary: input.summary,
    direction: input.direction ?? undefined,
  });
  return { id: touch.id, recordId: input.id };
}

async function setNextStep(input: { id: string; nextStep: string; date: string | null }) {
  return trackMcpWrite("set_next_step", `Set the next step to ${input.nextStep}`, input.id, () => saveNext(input));
}

async function saveNext(input: { id: string; nextStep: string; date: string | null }) {
  assertLocalWriteAllowed();
  await setNextSteps([input.id], input.nextStep, input.date);
  return { id: input.id, nextStep: input.nextStep, date: input.date };
}

async function giveLeadFeedback(input: { id: string; verdict: "good" | "bad"; reasons: string[]; note: string }) {
  const detail = input.verdict === "bad" ? "Disqualified the lead" : "Marked the lead good";
  return trackMcpWrite("give_lead_feedback", detail, input.id, () => saveFeedback(input));
}

async function saveFeedback(input: { id: string; verdict: "good" | "bad"; reasons: string[]; note: string }) {
  assertLocalWriteAllowed();
  const saved = await saveLeadVerdict({
    recordId: input.id,
    verdict: input.verdict,
    reasons: input.reasons,
    note: input.note,
    source: "agent",
  });
  return { id: input.id, feedbackId: saved.feedbackId, verdict: input.verdict };
}

async function createDraft(input: { recordId: string; to: string; subject: string; body: string }) {
  assertLocalWriteAllowed();
  const record = await db.record.findUnique({ where: { id: input.recordId }, select: { id: true } });
  if (!record) throw new Error("That card was not found.");
  return trackMcpWrite("create_gmail_draft", `Draft to ${input.to}`, input.recordId, async () => {
    const saved = await saveGmailDraft(input);
    noteMcpDraft(saved.draftId);
    return { id: input.recordId, url: saved.url };
  });
}

async function addInterviewRound(input: { recordId: string; round: string; date: string; interviewer: string }) {
  assertLocalWriteAllowed();
  if (!(INTERVIEW_ROUND_TYPES as readonly string[]).includes(input.round)) throw new Error("Choose a round type.");
  const record = await db.record.findUnique({ where: { id: input.recordId }, select: { id: true } });
  if (!record) throw new Error("That card was not found.");
  const rounds = await db.interviewRound.findMany({ where: { recordId: input.recordId }, select: { number: true } });
  const number = Math.max(0, ...rounds.map((round) => round.number)) + 1;
  return trackMcpWrite("add_interview_round", `Add a ${input.round} interview`, input.recordId, async () => {
    await saveInterviewRound({
      recordId: input.recordId,
      number,
      type: input.round as (typeof INTERVIEW_ROUND_TYPES)[number],
      date: torontoNoon(input.date),
      interviewer: input.interviewer,
      status: "scheduled",
    });
    return { id: input.recordId, round: input.round, date: input.date, interviewer: input.interviewer };
  });
}

async function acceptSuggestion(input: { suggestionId: string }) {
  assertLocalWriteAllowed();
  const suggestion = await db.suggestion.findUnique({ where: { id: input.suggestionId } });
  if (!suggestion || suggestion.status !== "pending") throw new Error("That suggestion is no longer waiting.");
  const payload = payloadRecord(suggestion.payload);
  const known = suggestion.recordId || payloadText(payload.recordId) || null;
  return trackMcpWrite("accept_suggestion", "Accept a suggestion", known, async () => {
    noteMcpSuggestion(suggestion.id, suggestion.status);
    const saved = await acceptInboxSuggestion(suggestionInput(suggestion, payload));
    return { id: saved.recordId ?? known, suggestionId: suggestion.id };
  });
}

async function addContact(input: { recordId: string; linkedinUrl: string; name: string; position: string | null }) {
  assertLocalWriteAllowed();
  const record = await db.record.findUnique({ where: { id: input.recordId }, select: { id: true, companyId: true, org: true } }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("That card was not found.");
  const url = linkedInProfileUrl(input.linkedinUrl);
  return trackMcpWrite("add_contact", `Add ${input.name}`, input.recordId, async () => {
    const existing = await db.person.findUnique({ where: { linkedinUrl: url } });
    const person =
      existing ??
      (await db.person.create({
        data: {
          ...splitPersonName(input.name),
          linkedinUrl: url,
          title: input.position,
          company: record.company,
          companyId: record.companyId,
          status: "Invite sent",
          source: "ai",
        },
      }));
    if (existing) {
      // Fill a name that is a URL or handle and an empty title. A real name
      // or title is kept. A contact with no company takes the card's.
      const patch = {
        ...addContactPatch(existing, { name: input.name, position: input.position }),
        ...(companyOnLink(existing, { companyId: record.companyId, companyName: record.company }) ?? {}),
        status: existing.status === "Not contacted" ? "Invite sent" : existing.status,
      };
      await db.person.update({ where: { id: existing.id }, data: patch });
    }
    const link = await db.personLink.findUnique({ where: { personId_recordId: { personId: person.id, recordId: input.recordId } } });
    const created =
      link ??
      (await db.personLink.create({
        data: { personId: person.id, recordId: input.recordId, outreachAt: new Date(), role: suggestRole(existing?.title?.trim() || input.position) },
      }));
    noteMcpPerson({
      personId: person.id,
      created: !existing,
      linkId: created.id,
      linkCreated: !link,
      status: existing?.status ?? null,
      title: existing?.title ?? null,
      before: existing ? personBefore(existing) : undefined,
    });
    const status = existing && existing.status !== "Not contacted" ? existing.status : "Invite sent";
    return { id: input.recordId, contactId: person.id, personId: person.id, linkedinUrl: url, status };
  });
}

async function updateContactStatus(input: { contactId: string; status: (typeof CONTACT_STATUSES)[number] }) {
  assertLocalWriteAllowed();
  const person = await db.person.findUnique({ where: { id: input.contactId }, include: { links: { select: { recordId: true }, take: 1 } } });
  if (!person) throw new Error("That person was not found.");
  const recordId = person.links[0]?.recordId ?? null;
  return trackMcpWrite("update_contact_status", `Set ${fullName(person)} to ${input.status}`, recordId, async () => {
    noteMcpPerson({ personId: person.id, created: false, linkId: null, linkCreated: false, status: person.status, title: person.title });
    await db.person.update({ where: { id: person.id }, data: { status: input.status } });
    return { id: recordId, contactId: person.id, personId: person.id, status: input.status };
  });
}

// update_contact: change name, title, company, email or relationship. Undo
// puts every field back.
async function updateContact(input: UpdateContactInput) {
  assertLocalWriteAllowed();
  const person = await db.person.findUnique({ where: { id: input.contactId }, include: { links: { select: { recordId: true }, take: 1 } } });
  if (!person) throw new Error("That contact was not found.");
  let company: CompanyRef | null = null;
  if (input.companyId) {
    company = await db.company.findUnique({ where: { id: input.companyId }, select: { id: true, name: true } });
    if (!company) throw new Error("That company was not found.");
  }
  const recordId = person.links[0]?.recordId ?? null;
  return trackMcpWrite("update_contact", `Edit ${fullName(person)}`, recordId, async () => {
    if (!company && input.company) {
      const id = await resolveCompanyId({ name: input.company });
      company = await db.company.findUnique({ where: { id }, select: { id: true, name: true } });
    }
    const { patch, changes } = planContactUpdate(person, { ...input, company });
    noteMcpPerson({ personId: person.id, created: false, linkId: null, linkCreated: false, status: person.status, title: person.title, before: personBefore(person) });
    if (changes.length) await db.person.update({ where: { id: person.id }, data: patch });
    return { id: recordId, contactId: person.id, personId: person.id, changed: changes, unchanged: changes.length === 0 };
  });
}

function personBefore(person: PersonBefore): PersonBefore {
  return {
    firstName: person.firstName,
    lastName: person.lastName,
    title: person.title,
    company: person.company,
    companyId: person.companyId,
    email: person.email,
    relationship: person.relationship,
  };
}

function suggestionInput(suggestion: { id: string; kind: string; sourceSubject: string | null }, payload: Record<string, unknown>) {
  if (suggestion.kind === "new_lead") {
    const company = payloadText(payload.company) || suggestion.sourceSubject || "";
    if (!company) throw new Error("That suggestion has no company.");
    return { id: suggestion.id, kind: "new_lead" as const, pipeline: payload.pipeline === "fractional" ? "fractional" as const : "job" as const, company, role: payloadText(payload.role) };
  }
  if (suggestion.kind === "move_card") {
    return { id: suggestion.id, kind: "move_card" as const, closedReason: payloadText(payload.closedReason) || payloadText(payload.reason) || "No response" };
  }
  if (suggestion.kind === "log_touch") {
    return { id: suggestion.id, kind: "log_touch" as const, summary: payloadText(payload.summary) || payloadText(payload.quote) || suggestion.sourceSubject || "Email reply" };
  }
  if (suggestion.kind === "add_interview_round") {
    const type = payloadText(payload.type);
    return {
      id: suggestion.id,
      kind: "add_interview_round" as const,
      type: (INTERVIEW_ROUND_TYPES as readonly string[]).includes(type) ? type : "other",
      interviewer: payloadText(payload.interviewer) || undefined,
    };
  }
  throw new Error("That suggestion is no longer waiting.");
}

function payloadRecord(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function payloadText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

async function searchPeopleTool(input: { query: string; relationship: string | null; pipeline: string | null }) {
  const rows = await listPeople({ query: input.query, relationship: input.relationship ?? undefined, pipeline: input.pipeline ?? undefined });
  return rows.slice(0, 50).map((row) => ({
    id: row.id,
    name: row.name,
    title: row.title,
    company: row.company,
    relationship: row.relationship,
    status: row.status,
    email: row.email,
    linkedinUrl: row.linkedinUrl,
    lastTouch: row.lastTouch,
    nextStep: row.nextStep,
    cards: row.cards,
  }));
}

async function getPersonTool(id: string) {
  const person = await getPerson(id);
  if (!person) throw new Error("That person was not found.");
  return person;
}

async function linkPersonToCardTool(input: {
  recordId: string;
  personId: string | null;
  name: string | null;
  linkedinUrl: string | null;
  title: string | null;
  relationship: string | null;
  role: string | null;
}) {
  assertLocalWriteAllowed();
  const record = await db.record.findUnique({ where: { id: input.recordId }, select: { id: true, companyId: true, org: true } }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("That card was not found.");
  return trackMcpWrite("link_person_to_card", `Link ${input.name ?? "a person"} to the card`, input.recordId, async () => {
    let personId = input.personId;
    let created = false;
    if (!personId) {
      const url = input.linkedinUrl ? linkedInProfileUrl(input.linkedinUrl) : null;
      const existing = url ? await db.person.findUnique({ where: { linkedinUrl: url }, select: { id: true } }) : null;
      if (existing) personId = existing.id;
      else {
        const person = await db.person.create({
          data: {
            ...splitPersonName(input.name ?? ""),
            linkedinUrl: url,
            title: input.title,
            company: record.company,
            companyId: record.companyId,
            relationship: relationshipOf(input.relationship),
            source: "ai",
          },
        });
        personId = person.id;
        created = true;
      }
    }
    const person = await db.person.findUnique({ where: { id: personId } });
    if (!person) throw new Error("That person was not found.");
    const link = await linkPerson({ personId, recordId: input.recordId, role: input.role });
    noteMcpPerson({ personId, created, linkId: link.linkId, linkCreated: link.created, status: person.status, title: person.title, before: personBefore(person) });
    return { id: input.recordId, personId, linkId: link.linkId, linked: true, name: fullName(person) };
  });
}

async function enrichRecord(input: { id: string; fields: Record<string, string>; overwrite: boolean }) {
  assertLocalWriteAllowed();
  const record = await db.record.findUnique({
    where: { id: input.id },
    select: { id: true, org: true },
  }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("That card was not found.");
  const updates = enrichUpdates(record, input.fields, input.overwrite);
  return trackMcpWrite("enrich_record", "Save company research", input.id, async () => {
    if (updates.length) {
      const data: Partial<Record<EnrichColumn, string>> = {};
      for (const update of updates) data[update.column] = update.value;
      await updateCard(input.id, data);
    }
    return { id: input.id, filled: updates.map((update) => update.column) };
  });
}

async function saveDraft(input: { id: string; kind: string; text: string }) {
  assertLocalWriteAllowed();
  if (!(SAVE_DRAFT_KINDS as readonly string[]).includes(input.kind)) {
    throw new Error(`Choose one of these kinds: ${SAVE_DRAFT_KINDS.join(", ")}.`);
  }
  const record = await db.record.findUnique({ where: { id: input.id }, select: { id: true } });
  if (!record) throw new Error("That card was not found. Call search_records to find its id.");
  const kind = input.kind as SaveDraftKind;
  return trackMcpWrite("save_draft", `Save the ${kind}`, input.id, async () => {
    const draft = await db.draft.create({ data: { recordId: input.id, type: KIND_TO_TYPE[kind], text: input.text.trim(), source: "ai" } });
    noteMcpAppDraft(draft.id);
    return { id: input.id, kind, draftId: draft.id };
  });
}

async function setLeadScore(input: {
  id: string;
  score: number;
  verdict: "good" | "bad";
  reasons: string[];
  openQuestions: string[] | null;
  answers: { question: string; answer: string }[];
}) {
  assertLocalWriteAllowed();
  const record = await db.record.findUnique({ where: { id: input.id }, select: { id: true, leadQuestions: true } });
  if (!record) throw new Error("That card was not found.");
  const detail = input.verdict === "bad" ? "Scored the lead as bad" : "Scored the lead as good";
  return trackMcpWrite("set_lead_score", detail, input.id, async () => {
    const at = new Date().toISOString();
    await writeLeadScore(input.id, {
      score: input.score,
      verdict: input.verdict,
      reasons: input.reasons,
      confidence: "stated",
      // Without open_questions the saved ones stay.
      questions: input.openQuestions ?? readList(record.leadQuestions),
      answers: input.answers.map((item) => ({ ...item, at })),
      by: currentMcpActorName() || "your AI",
    });
    return { id: input.id, score: input.score, verdict: input.verdict };
  });
}

async function createCards(): Promise<CreateCard[]> {
  const rows = await db.record.findMany({
    select: {
      id: true,
      name: true,
      org: true,
      stage: true,
      closedReason: true,
      disqualifiedAt: true,
      stageEnteredAt: true,
    },
  });
  return rows.map(cardView).map((row) => ({
    id: row.id,
    name: row.name,
    company: row.company,
    website: row.website,
    companyLinkedin: row.companyLinkedin,
    aliases: parseAliases(row.aliases),
    stage: row.stage,
    closedReason: row.closedReason,
    disqualifiedAt: row.disqualifiedAt?.toISOString() ?? null,
    stageEnteredAt: row.stageEnteredAt.toISOString(),
  }));
}

async function attachLink(id: string, role: string | null, link: string | null) {
  const record = await db.record.findUnique({ where: { id }, select: { role: true, link: true, jobPostUrl: true } });
  if (!record) throw new Error("Record not found");
  await db.record.update({
    where: { id },
    data: {
      role: record.role || role,
      link: record.link || link,
      jobPostUrl: record.jobPostUrl || link,
    },
  });
}

function publicCard(row: {
  id: string;
  pipeline: string;
  stage: string;
  step: string | null;
  name: string;
  company: string | null;
  role: string | null;
  nextStep: string | null;
  nextStepDate: Date | null;
  lastTouchDate: Date | null;
  link: string | null;
  website: string | null;
  companyLinkedin: string | null;
  description: string | null;
  employees: string | null;
  hq: string | null;
  fundingRound: string | null;
  remotePolicy: string | null;
  notes: string | null;
  leadScore: number | null;
  leadVerdict: string | null;
  disqualifiedAt: Date | null;
}, names?: { job: string; fractional: string }) {
  return {
    id: row.id,
    pipeline: row.pipeline,
    pipelineName: names ? (row.pipeline === "fractional" ? names.fractional : names.job) : undefined,
    stage: row.stage,
    step: row.step,
    company: row.company?.trim() || row.name,
    role: row.role,
    nextStep: row.nextStep,
    nextStepDate: row.nextStepDate?.toISOString() ?? null,
    lastTouchDate: row.lastTouchDate?.toISOString() ?? null,
    link: row.link,
    website: row.website,
    notes: row.notes ? row.notes.slice(0, 2000) : null,
    leadScore: row.leadScore,
    leadVerdict: row.leadVerdict,
    disqualifiedAt: row.disqualifiedAt?.toISOString() ?? null,
  };
}

function parseStringList(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

// The card's company as an object. get_record keeps the flat fields too.
function companyInfo(
  row: { companyId: string; company: string; aliases: string; website: string | null; companyLinkedin: string | null; description: string | null; hq: string | null; employees: string | null; fundingRound: string | null; fundingAmount: string | null; investors: string | null; remotePolicy: string | null },
  sharedBy: number,
) {
  return {
    id: row.companyId,
    name: row.company,
    aliases: parseAliases(row.aliases),
    sharedByCards: sharedBy,
    website: row.website,
    linkedin: row.companyLinkedin,
    description: row.description,
    hq: row.hq,
    employees: row.employees,
    fundingRound: row.fundingRound,
    fundingAmount: row.fundingAmount,
    investors: row.investors,
    remotePolicy: row.remotePolicy,
  };
}
