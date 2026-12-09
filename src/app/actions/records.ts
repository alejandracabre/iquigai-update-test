"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  CLOSED_REASONS,
  DISCARDED_STAGE,
  LOST_REASONS,
  INTERVIEW_ROUND_TYPES,
  INTERVIEW_STATUSES,
  ORIGINS,
  PIPELINES,
  RECORD_TYPES,
  RESEARCH_SOURCES,
  REMOTE_OPTIONS,
  SOURCES,
  TASK_STATUSES,
  TOUCH_CHANNELS,
  isPipeline,
  stagesFor,
  type Pipeline,
} from "@/lib/constants";
import { absorbUrlFields, looksLikeUrl } from "@/lib/card-links";
import { bumpLastTouch, torontoNoon } from "@/lib/dates";
import { cardView, createCard, dropEmptyCompanies, updateCard } from "@/lib/company-store";
import { db } from "@/lib/db";
import { personStatus, relationshipLabel } from "@/lib/people";
import { directionFor, dueItems } from "@/lib/follow-ups";
import { removeRecordEvents, syncInterviewRound } from "@/lib/google-calendar";
import { remapJourneyToPipeline, syncStepsToStage } from "@/lib/journey-store";
import { isMoveTouch, moveStep, moveTouchSummary, otherPipeline } from "@/lib/pipeline-move";
import { isLogTouch } from "@/lib/lead-score-panel";
import { loadPipelineSettings } from "@/lib/pipeline-settings";
import { redactSecret } from "@/lib/redact";
import { plainActionError } from "@/lib/sync-error";
import { applyInterview, forwardStep, FRACTIONAL_CLOSED_STEPS, FRACTIONAL_PROGRESS_STEPS, OFFER_STEPS, PROGRESS_STEPS } from "@/lib/steps";

const optionalText = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value === "") return null;
    return value;
  });

const optionalDate = z
  .union([z.string(), z.date(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === null || value === "") return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
      ctx.addIssue({ code: "custom", message: "Invalid date" });
      return z.NEVER;
    }
    return date;
  });

const createRecordSchema = z
  .object({
    pipeline: z.enum(PIPELINES),
    stage: z.string().trim().min(1),
    closedReason: z.enum(CLOSED_REASONS).nullable().optional(),
    name: z.string().trim().min(1),
    company: optionalText,
    role: optionalText,
    type: z.enum(RECORD_TYPES).nullable().optional(),
    source: z.enum(SOURCES).nullable().optional(),
    link: optionalText,
    firstContactDate: optionalDate,
    lastTouchDate: optionalDate,
    nextStep: optionalText,
    nextStepDate: optionalDate,
    remote: z.enum(REMOTE_OPTIONS).nullable().optional(),
    comp: optionalText,
    rateMonthly: z.number().finite().nullable().optional(),
    notes: optionalText,
    gmailThreadIds: z.array(z.string()).optional(),
  })
  .superRefine((value, ctx) => {
    if (!stagesFor(value.pipeline).includes(value.stage)) {
      ctx.addIssue({
        code: "custom",
        path: ["stage"],
        message: "Stage does not belong to this pipeline",
      });
    }
    if (value.stage === DISCARDED_STAGE && !value.closedReason) {
      ctx.addIssue({
        code: "custom",
        path: ["closedReason"],
        message: "closedReason is required when stage is Discarded",
      });
    }
  });

const updateRecordSchema = z.object({
  id: z.string().min(1),
  pipeline: z.enum(PIPELINES).optional(),
  stage: z.string().trim().min(1).optional(),
  closedReason: z.string().trim().nullable().optional(),
  step: optionalText,
  aliases: z.array(z.string()).optional(),
  name: z.string().trim().min(1).optional(),
  company: optionalText,
  role: optionalText,
  type: z.enum(RECORD_TYPES).nullable().optional(),
  source: z.enum(SOURCES).nullable().optional(),
  link: optionalText,
  firstContactDate: optionalDate,
  lastTouchDate: optionalDate,
  nextStep: optionalText,
  nextStepDate: optionalDate,
  remote: z.enum(REMOTE_OPTIONS).nullable().optional(),
  comp: optionalText,
  rateMonthly: z.number().finite().nullable().optional(),
  notes: optionalText,
  gmailThreadIds: z.array(z.string()).optional(),
  website: optionalText,
  description: optionalText,
  fundingRound: optionalText,
  fundingAmount: optionalText,
  fundingDate: optionalDate,
  employees: optionalText,
  pmCount: optionalText,
  matchRate: z.number().int().min(0).max(100).nullable().optional(),
  pitch: optionalText,
  hq: optionalText,
  investors: optionalText,
  companyLinkedin: optionalText,
  researchSource: z.enum(RESEARCH_SOURCES).nullable().optional(),
  openRoles: optionalText,
  openRolesUrl: optionalText,
  remotePolicy: optionalText,
  fieldMeta: z.string().optional(),
  origin: z.enum(ORIGINS).nullable().optional(),
  jobPostUrl: optionalText,
  jobBoardUrl: optionalText,
  hiringManager: optionalText,
  liveOpportunity: z.boolean().optional(),
});

const moveStageSchema = z.object({
  id: z.string().min(1),
  stage: z.string().trim().min(1),
  closedReason: z.string().trim().nullable().optional(),
  step: z.string().trim().nullable().optional(),
  note: optionalText,
});

const deleteRecordSchema = z.object({
  id: z.string().min(1),
});

const interviewRoundSchema = z.object({
  recordId: z.string().min(1),
  number: z.number().int().positive(),
  type: z.enum(INTERVIEW_ROUND_TYPES),
  date: optionalDate,
  interviewer: optionalText,
  status: z.enum(INTERVIEW_STATUSES),
  questionsAsked: optionalText,
  keywords: optionalText,
  lookingFor: optionalText,
  myQuestions: optionalText,
  bestProject: optionalText,
  secondProject: optionalText,
  notes: optionalText,
});

const updateInterviewRoundSchema = interviewRoundSchema.partial().extend({
  id: z.string().min(1),
});

const taskSchema = z.object({
  recordId: z.string().min(1).nullable().optional(),
  date: optionalDate,
  action: z.string().trim().min(1),
  docUrl: optionalText,
  status: z.enum(TASK_STATUSES),
});

const updateTaskSchema = taskSchema.partial().extend({
  id: z.string().min(1),
});

const addTouchSchema = z.object({
  recordId: z.string().min(1),
  date: z.union([z.string().min(1), z.date()]).transform((value, ctx) => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
      ctx.addIssue({ code: "custom", message: "Invalid date" });
      return z.NEVER;
    }
    return date;
  }),
  channel: z.enum(TOUCH_CHANNELS),
  summary: z.string().trim().min(1),
  direction: z.enum(["in", "out"]).optional(),
});

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new Error(result.error.issues.map((issue) => issue.message).join("; "));
  }
  return result.data;
}

function assertPipeline(value: string): Pipeline {
  if (!isPipeline(value)) {
    throw new Error("Record has an unknown pipeline");
  }
  return value;
}

function assertStage(pipeline: Pipeline, stage: string) {
  if (!stagesFor(pipeline).includes(stage)) {
    throw new Error("Stage does not belong to this pipeline");
  }
}

function closedReasonFor(stage: string, closedReason: string | null | undefined) {
  if (stage === DISCARDED_STAGE) {
    if (!closedReason || (!(CLOSED_REASONS as readonly string[]).includes(closedReason) && closedReason !== "Declined offer")) {
      throw new Error("closedReason is required when stage is Discarded");
    }
    return closedReason;
  }
  if (stage === "Lost") {
    if (!closedReason) return null;
    const journeyReason = closedReason === "Rejected" || closedReason === "Withdrew" || closedReason === "Role closed" || closedReason === "Declined offer";
    if (!(LOST_REASONS as readonly string[]).includes(closedReason) && !journeyReason) {
      throw new Error("That is not a lost reason");
    }
    return closedReason;
  }
  return null;
}

function appendNote(current: string | null, note: string | null | undefined): string | null {
  const text = note?.trim();
  if (!text) return current;
  if (!current) return text;
  if (current.split("\n").includes(text)) return current;
  return `${current}\n${text}`;
}

export async function loadRecordPanel(id: string) {
  if (!id) throw new Error("Record not found");
  try {
    return await readRecordPanel(id);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error(`card: ${redactSecret(detail).slice(0, 300)}`);
    throw new Error(plainActionError(error, "Couldn't load this card."));
  }
}

// A cheap check for the open card window: changes when the card or its
// company was written anywhere (another tab, the MCP, a sync).
export async function loadCardStamp(id: string): Promise<string | null> {
  if (!id) return null;
  const found = await db.record.findUnique({ where: { id }, select: { updatedAt: true, org: { select: { updatedAt: true } } } });
  if (!found) return null;
  return `${found.updatedAt.toISOString()}|${found.org.updatedAt.toISOString()}`;
}

async function readRecordPanel(id: string) {
  const [found, rules, dismissals] = await Promise.all([
    db.record.findUnique({
      where: { id },
      include: {
        org: true,
        draftItems: { orderBy: { createdAt: "desc" }, select: { id: true, type: true, text: true, createdAt: true, gmailDraftId: true, personId: true } },
        touches: { orderBy: { date: "desc" }, select: { id: true, date: true, channel: true, summary: true, direction: true } },
        personLinks: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            role: true,
            outreachAt: true,
            person: { select: { id: true, firstName: true, lastName: true, title: true, linkedinUrl: true, email: true, relationship: true, status: true } },
          },
        },
        interviewRounds: {
          orderBy: { number: "asc" },
          select: { id: true, number: true, type: true, date: true, interviewer: true, status: true },
        },
      },
    }),
    db.followUpRule.findMany({ where: { active: true } }),
    db.followUpDismissal.findMany({ where: { recordId: id } }),
  ]);
  if (!found) throw new Error("Record not found");
  const record = cardView(found);
  const otherCards = await db.record.findMany({
    where: { companyId: record.companyId, id: { not: record.id } },
    select: { id: true, name: true, role: true, pipeline: true, stage: true, step: true },
    orderBy: { updatedAt: "desc" },
  });
  const follow = dueItems(
    [
      {
        id: record.id,
        pipeline: record.pipeline,
        stage: record.stage,
        step: record.step,
        name: record.name,
        company: record.company,
        firstContactDate: record.firstContactDate,
        stageEnteredAt: record.stageEnteredAt,
        nextStepDate: record.nextStepDate,
        createdAt: record.createdAt,
        touches: record.touches.map((touch) => ({
          id: touch.id,
          date: touch.date,
          direction: touch.direction === "in" ? ("in" as const) : ("out" as const),
          log: isLogTouch(touch.summary),
        })),
        rounds: record.interviewRounds.map((round) => ({ id: round.id, date: round.date, status: round.status })),
        contacts: record.personLinks.map((link) => ({ id: link.person.id, sentAt: link.outreachAt })),
      },
    ],
    rules,
    dismissals,
  )[0];
  return {
    touches: record.touches.map((touch) => ({
      id: touch.id,
      date: touch.date.toISOString(),
      channel: touch.channel,
      summary: touch.summary,
    })),
    people: record.personLinks.map((link) => ({
      linkId: link.id,
      id: link.person.id,
      name: `${link.person.firstName} ${link.person.lastName}`.trim(),
      title: link.person.title,
      role: link.role,
      relationship: relationshipLabel(link.person.relationship),
      status: personStatus(link.person.status) ?? "Not contacted",
      linkedinUrl: link.person.linkedinUrl,
      email: link.person.email,
    })),
    rounds: record.interviewRounds.map((round) => ({
      id: round.id,
      number: round.number,
      type: round.type,
      date: round.date?.toISOString() ?? null,
      interviewer: round.interviewer,
      status: round.status,
    })),
    followUp: follow
      ? { recordId: follow.recordId, ruleId: follow.ruleId, basisKey: follow.basisKey, why: follow.why, due: follow.due.toISOString() }
      : null,
    drafts: record.draftItems.map((draft) => ({
      id: draft.id,
      type: draft.type,
      text: draft.text,
      createdAt: draft.createdAt.toISOString(),
      inGmail: Boolean(draft.gmailDraftId),
      personId: draft.personId,
    })),
    company: { id: record.companyId, name: record.company, sharedBy: otherCards.length + 1 },
    otherCards,
  };
}

export async function createRecord(input: z.input<typeof createRecordSchema>, options?: { skipLeadScore?: boolean }) {
  const data = parse(createRecordSchema, input);
  const settings = await loadPipelineSettings();
  if (!settings.secondEnabled && data.pipeline === "fractional") throw new Error("The second pipeline is off.");
  const placed = absorbUrlFields({ name: data.name, company: data.company ?? null, website: null });
  const record = await createCard({
      pipeline: data.pipeline,
      stage: data.stage,
      closedReason: closedReasonFor(data.stage, data.closedReason),
      name: placed.name,
      company: placed.company,
      website: placed.website,
      role: data.role,
      type: data.type,
      source: data.source,
      link: data.link,
      firstContactDate: data.firstContactDate,
      lastTouchDate: data.lastTouchDate,
      nextStep: data.nextStep,
      nextStepDate: data.nextStepDate,
      remote: data.remote,
      comp: data.comp,
      rateMonthly: data.rateMonthly,
      notes: data.notes,
      gmailThreadIds: JSON.stringify(data.gmailThreadIds ?? []),
  });
  const { enforceLeadRules } = await import("@/lib/lead-rules-store");
  await enforceLeadRules({
    id: record.id,
    name: record.name,
    company: record.company,
    stage: record.stage,
    pipeline: record.pipeline,
    role: record.role,
    description: record.description,
    remote: record.remote,
    hq: record.hq,
    remotePolicy: record.remotePolicy,
    employees: record.employees,
    industry: null,
    comp: record.comp,
  });
  if (record.stage === "Lead" && !options?.skipLeadScore) {
    const { scoreNewLead } = await import("@/lib/lead-score-store");
    const fresh = await db.record.findUnique({ where: { id: record.id }, select: { disqualifiedAt: true } });
    if (!fresh?.disqualifiedAt) await scoreNewLead(record.id).catch(() => undefined);
  }
  revalidatePath("/");
  revalidatePath("/today");
  return record;
}

export async function updateRecord(input: z.input<typeof updateRecordSchema>) {
  const data = parse(updateRecordSchema, input);
  const found = await db.record.findUnique({ where: { id: data.id }, include: { org: true } });
  if (!found) {
    throw new Error("Record not found");
  }
  const existing = cardView(found);

  if (looksLikeUrl(data.name ?? existing.name) || looksLikeUrl(data.company === undefined ? existing.company : data.company)) {
    const placed = absorbUrlFields({
      name: data.name ?? existing.name,
      company: data.company === undefined ? existing.company : data.company,
      website: data.website === undefined ? existing.website : data.website,
    });
    data.name = placed.name;
    data.company = placed.company;
    data.website = placed.website;
  }

  const pipeline = data.pipeline ?? assertPipeline(existing.pipeline);
  const stage = data.stage ?? existing.stage;
  assertStage(pipeline, stage);

  const closedReason =
    data.stage !== undefined || data.closedReason !== undefined
      ? closedReasonFor(stage, data.closedReason === undefined ? existing.closedReason : data.closedReason)
      : undefined;

  const record = await updateCard(data.id, {
      pipeline: data.pipeline,
      stage: data.stage,
      closedReason,
      name: data.name,
      company: data.company,
      role: data.role,
      type: data.type,
      source: data.source,
      link: data.link,
      firstContactDate: data.firstContactDate,
      lastTouchDate: data.lastTouchDate,
      nextStep: data.nextStep,
      nextStepDate: data.nextStepDate,
      remote: data.remote,
      comp: data.comp,
      rateMonthly: data.rateMonthly,
      notes: data.notes,
      gmailThreadIds:
        data.gmailThreadIds === undefined ? undefined : JSON.stringify(data.gmailThreadIds),
      website: data.website,
      description: data.description,
      fundingRound: data.fundingRound,
      fundingAmount: data.fundingAmount,
      fundingDate: data.fundingDate,
      employees: data.employees,
      pmCount: data.pmCount,
      matchRate: data.matchRate,
      pitch: data.pitch,
      hq: data.hq,
      investors: data.investors,
      companyLinkedin: data.companyLinkedin,
      researchSource: data.researchSource,
      openRoles: data.openRoles,
      openRolesUrl: data.openRolesUrl,
      remotePolicy: data.remotePolicy,
      fieldMeta: data.fieldMeta,
      origin: data.origin,
      jobPostUrl: data.jobPostUrl,
      jobBoardUrl: data.jobBoardUrl,
      hiringManager: data.hiringManager,
      liveOpportunity: data.liveOpportunity,
      step: data.step,
      aliases: data.aliases === undefined ? undefined : JSON.stringify(data.aliases),
      stageEnteredAt: data.stage !== undefined && data.stage !== existing.stage ? new Date() : undefined,
  });
  if (data.pipeline !== undefined && data.pipeline !== existing.pipeline) await remapJourneyToPipeline(data.id);
  else if (data.stage !== undefined && data.stage !== existing.stage) await syncStepsToStage(data.id, data.stage);
  revalidatePath("/");
  revalidatePath("/today");
  return record;
}

export async function setNextSteps(ids: string[], nextStep: string | null, nextStepDate: string | null): Promise<void> {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
  if (!unique.length) throw new Error("Select a card first");
  await db.record.updateMany({
    where: { id: { in: unique } },
    data: {
      nextStep: nextStep?.trim() || null,
      nextStepDate: nextStepDate ? torontoNoon(nextStepDate) : null,
    },
  });
  revalidatePath("/");
  revalidatePath("/today");
}

export async function moveStage(input: z.input<typeof moveStageSchema>) {
  const data = parse(moveStageSchema, input);
  const existing = await db.record.findUnique({ where: { id: data.id } });
  if (!existing) {
    throw new Error("Record not found");
  }

  const pipeline = assertPipeline(existing.pipeline);
  assertStage(pipeline, data.stage);

  let step = existing.step;
  let furthestStep = existing.furthestStep;
  let notes = existing.notes;
  if (pipeline === "job" && data.stage === "In progress") {
    step = data.step && (PROGRESS_STEPS as readonly string[]).includes(data.step) ? data.step : "Screening";
    furthestStep = forwardStep(furthestStep, step);
  } else if (pipeline === "job" && data.stage === "Offer") {
    step = data.step && (OFFER_STEPS as readonly string[]).includes(data.step) ? data.step : "Offer received";
    furthestStep = forwardStep(furthestStep, "Offer received");
  } else if (pipeline === "job" && data.stage === DISCARDED_STAGE) {
    notes = appendNote(notes, data.note);
  } else if (pipeline === "job" && data.stage === "Applied") {
    step = null;
    furthestStep = forwardStep(furthestStep, "Applied");
  } else if (pipeline === "job" && data.stage === "Lead") {
    step = null;
  } else if (pipeline === "fractional" && data.stage === "In progress") {
    step = data.step && (FRACTIONAL_PROGRESS_STEPS as readonly string[]).includes(data.step) ? data.step : "Intro call";
  } else if (pipeline === "fractional" && data.stage === "Closed") {
    step = data.step && (FRACTIONAL_CLOSED_STEPS as readonly string[]).includes(data.step) ? data.step : null;
  } else if (pipeline === "fractional" && (data.stage === "Lead" || data.stage === "Contacted" || data.stage === "Lost")) {
    step = null;
    if (data.stage === "Lost") notes = appendNote(notes, data.note);
  }

  const record = await db.record.update({
    where: { id: data.id },
    data: {
      stage: data.stage,
      closedReason: closedReasonFor(data.stage, data.closedReason),
      step,
      furthestStep: pipeline === "job" ? furthestStep : undefined,
      notes: notes === existing.notes ? undefined : notes,
      stageEnteredAt: data.stage !== existing.stage ? new Date() : undefined,
    },
  });
  await syncStepsToStage(record.id, data.stage);
  revalidatePath("/");
  revalidatePath("/today");
  return record;
}

const movePipelineSchema = z.object({
  id: z.string().min(1),
  stage: z.string().min(1),
  step: z.string().trim().nullable().optional(),
});

const undoPipelineSchema = z.object({
  id: z.string().min(1),
  touchId: z.string().min(1),
  pipeline: z.enum(PIPELINES),
  stage: z.string().min(1),
  step: z.string().nullable(),
  stageEnteredAt: z.string().min(1),
});

export async function movePipeline(input: z.input<typeof movePipelineSchema>) {
  const data = parse(movePipelineSchema, input);
  const existing = await db.record.findUnique({ where: { id: data.id } });
  if (!existing) throw new Error("Record not found");
  const from = assertPipeline(existing.pipeline);
  const settings = await loadPipelineSettings();
  if (!settings.secondEnabled) throw new Error("The second pipeline is off.");
  const to = otherPipeline(from);
  assertStage(to, data.stage);
  const step = moveStep(to, data.stage, data.step);
  const now = new Date();
  const touch = await db.$transaction(async (tx) => {
    await tx.record.update({
      where: { id: existing.id },
      data: {
        pipeline: to,
        stage: data.stage,
        step,
        stageEnteredAt: now,
      },
    });
    return tx.touch.create({
      data: {
        recordId: existing.id,
        date: now,
        channel: "other",
        summary: moveTouchSummary(from, { job: settings.job, fractional: settings.fractional }),
        direction: "out",
      },
    });
  });
  // Keep done steps that exist in the new pipeline, then tick to the stage.
  await remapJourneyToPipeline(existing.id);
  revalidatePath("/");
  revalidatePath("/today");
  revalidatePath("/performance");
  return {
    id: existing.id,
    touchId: touch.id,
    pipeline: from,
    stage: existing.stage,
    step: existing.step,
    stageEnteredAt: existing.stageEnteredAt.toISOString(),
    nextPipeline: to,
    nextStage: data.stage,
    nextStep: step,
  };
}

export async function undoPipelineMove(input: z.input<typeof undoPipelineSchema>) {
  const data = parse(undoPipelineSchema, input);
  const existing = await db.record.findUnique({ where: { id: data.id } });
  if (!existing) throw new Error("Record not found");
  assertStage(data.pipeline, data.stage);
  const entered = new Date(data.stageEnteredAt);
  if (Number.isNaN(entered.getTime())) throw new Error("Invalid date");
  await db.$transaction(async (tx) => {
    await tx.record.update({
      where: { id: data.id },
      data: {
        pipeline: data.pipeline,
        stage: data.stage,
        step: data.step,
        stageEnteredAt: entered,
      },
    });
    const touch = await tx.touch.findUnique({ where: { id: data.touchId } });
    if (touch && touch.recordId === data.id && isMoveTouch(touch.summary)) {
      await tx.touch.delete({ where: { id: touch.id } });
    }
  });
  await remapJourneyToPipeline(data.id);
  revalidatePath("/");
  revalidatePath("/today");
  revalidatePath("/performance");
}

export async function deleteRecord(input: z.input<typeof deleteRecordSchema>) {
  const data = parse(deleteRecordSchema, input);
  await removeRecordEvents(data.id).catch(() => undefined);
  const record = await db.record.delete({ where: { id: data.id } });
  await dropEmptyCompanies([record.companyId]);
  revalidatePath("/");
  revalidatePath("/today");
  return record;
}

export async function addTouch(input: z.input<typeof addTouchSchema>) {
  const data = parse(addTouchSchema, input);
  const existing = await db.record.findUnique({ where: { id: data.recordId } });
  if (!existing) {
    throw new Error("Record not found");
  }

  const touch = await db.$transaction(async (tx) => {
    const created = await tx.touch.create({
      data: {
        recordId: data.recordId,
        date: data.date,
        channel: data.channel,
        summary: data.summary,
        direction: data.direction ?? directionFor(data.channel, data.summary),
      },
    });
    const lastTouchDate = bumpLastTouch(existing.lastTouchDate, data.date);
    if (lastTouchDate && lastTouchDate !== existing.lastTouchDate) {
      await tx.record.update({
        where: { id: data.recordId },
        data: { lastTouchDate },
      });
    }
    return created;
  });

  revalidatePath("/");
  revalidatePath("/today");
  return touch;
}

async function applyRoundEffects(
  record: {
    id: string;
    pipeline: string;
    stage: string;
    step: string | null;
    furthestStep: string | null;
    lastTouchDate: Date | null;
  },
  type: string,
  date: Date | null | undefined,
  number: number,
) {
  const moved =
    record.pipeline === "job"
      ? applyInterview({
          stage: record.stage,
          step: record.step,
          furthestStep: record.furthestStep,
          type,
          number,
          date: date ?? null,
        })
      : null;
  const lastTouchDate = bumpLastTouch(record.lastTouchDate, date);
  if (!moved && lastTouchDate === (record.lastTouchDate ?? null)) return;
  await db.record.update({
    where: { id: record.id },
    data: {
      stage: moved?.stage,
      step: moved?.step,
      furthestStep: moved?.furthestStep,
      lastTouchDate: lastTouchDate ?? undefined,
    },
  });
  if (moved?.stage && moved.stage !== record.stage) await syncStepsToStage(record.id, moved.stage);
}

export async function addInterviewRound(input: z.input<typeof interviewRoundSchema>) {
  const data = parse(interviewRoundSchema, input);
  const existing = await db.record.findUnique({ where: { id: data.recordId } });
  if (!existing) throw new Error("Record not found");

  const round = await db.interviewRound.create({
    data: {
      recordId: data.recordId,
      number: data.number,
      type: data.type,
      date: data.date,
      interviewer: data.interviewer,
      status: data.status,
      questionsAsked: data.questionsAsked,
      keywords: data.keywords,
      lookingFor: data.lookingFor,
      myQuestions: data.myQuestions,
      bestProject: data.bestProject,
      secondProject: data.secondProject,
      notes: data.notes,
    },
  });
  await applyRoundEffects(existing, data.type, data.date, data.number);
  await syncInterviewRound(round.id).catch(() => undefined);
  revalidatePath("/");
  revalidatePath("/today");
  return round;
}

export async function updateInterviewRound(input: z.input<typeof updateInterviewRoundSchema>) {
  const data = parse(updateInterviewRoundSchema, input);
  const existing = await db.interviewRound.findUnique({
    where: { id: data.id },
    include: { record: true },
  });
  if (!existing) throw new Error("Interview round not found");

  const round = await db.interviewRound.update({
    where: { id: data.id },
    data: {
      number: data.number,
      type: data.type,
      date: data.date,
      interviewer: data.interviewer,
      status: data.status,
      questionsAsked: data.questionsAsked,
      keywords: data.keywords,
      lookingFor: data.lookingFor,
      myQuestions: data.myQuestions,
      bestProject: data.bestProject,
      secondProject: data.secondProject,
      notes: data.notes,
    },
  });
  await applyRoundEffects(existing.record, round.type, round.date, round.number);
  await syncInterviewRound(round.id).catch(() => undefined);
  revalidatePath("/");
  revalidatePath("/today");
  return round;
}

export async function addTask(input: z.input<typeof taskSchema>) {
  const data = parse(taskSchema, input);
  const record = data.recordId ? await db.record.findUnique({ where: { id: data.recordId } }) : null;
  if (data.recordId && !record) throw new Error("Record not found");

  const task = await db.task.create({
    data: {
      recordId: data.recordId,
      date: data.date,
      action: data.action,
      docUrl: data.docUrl,
      status: data.status,
    },
  });
  if (record) {
    const lastTouchDate = bumpLastTouch(record.lastTouchDate, data.date);
    if (lastTouchDate && lastTouchDate !== record.lastTouchDate) {
      await db.record.update({ where: { id: record.id }, data: { lastTouchDate } });
    }
  }
  revalidatePath("/");
  return task;
}

export async function updateTask(input: z.input<typeof updateTaskSchema>) {
  const data = parse(updateTaskSchema, input);
  const existing = await db.task.findUnique({ where: { id: data.id }, include: { record: true } });
  if (!existing) throw new Error("Task not found");

  const task = await db.task.update({
    where: { id: data.id },
    data: {
      recordId: data.recordId,
      date: data.date,
      action: data.action,
      docUrl: data.docUrl,
      status: data.status,
    },
  });
  const record =
    task.recordId == null
      ? null
      : task.recordId === existing.recordId
        ? existing.record
        : await db.record.findUnique({ where: { id: task.recordId } });
  if (record) {
    const lastTouchDate = bumpLastTouch(record.lastTouchDate, task.date);
    if (lastTouchDate && lastTouchDate !== record.lastTouchDate) {
      await db.record.update({ where: { id: record.id }, data: { lastTouchDate } });
    }
  }
  revalidatePath("/");
  return task;
}
