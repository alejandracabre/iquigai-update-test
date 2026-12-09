import { revalidatePath } from "next/cache";
import { CLOSED_REASONS, LOST_REASONS, stagesFor, type Pipeline } from "@/lib/constants";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { bumpLastTouch, torontoNoon, torontoTodayInput } from "@/lib/dates";
import { cardView } from "@/lib/company-store";
import { db } from "@/lib/db";
import { directionFor, dueItems } from "@/lib/follow-ups";
import { syncInterviewRound } from "@/lib/google-calendar";
import {
  channelForActivity,
  channelForStep,
  closeDestination,
  closeEntry,
  defaultTemplate,
  deriveSteps,
  focusJourneyChanges,
  forwardStage,
  furthestFor,
  isCloseOutcome,
  nextOpenStep,
  recordsStepTouch,
  isForeignJourney,
  remapSteps,
  stepsToTick,
  tickThroughIndex,
  pipelineOf,
  presentSteps,
  roundTypeForName,
  type ActivityType,
  type CardJourney,
  type CloseOutcome,
  type JourneyStepState,
  type TemplateStep,
} from "@/lib/card-journey";
import { isLogTouch } from "@/lib/lead-score-panel";
import { redactSecret } from "@/lib/redact";
import { plainActionError } from "@/lib/sync-error";
import { forwardStep } from "@/lib/steps";

export type JourneyPatch = {
  stage: string;
  step: string | null;
  furthestStep: string | null;
  closedReason: string | null;
  nextStep: string | null;
  nextStepDate: string | null;
  lastTouchDate: string | null;
  offerCalendar: { position: number; name: string; date: string } | null;
  movedStage: string | null;
};

export type JourneyView = {
  steps: Array<{
    position: number;
    name: string;
    stage: string;
    custom: boolean;
    interview: boolean;
    status: "done" | "open" | "skipped";
    current: boolean;
    doneAt: string | null;
    plannedAt: string | null;
    note: string | null;
    interviewer: string | null;
    questions: string | null;
    prep: string | null;
  }>;
  touches: Array<{ id: string; date: string; channel: string; summary: string }>;
  rounds: Array<{ id: string; stepName: string | null; date: string | null; interviewer: string | null; questions: string | null; notes: string | null }>;
  followUp: { recordId: string; ruleId: string; basisKey: string; why: string; due: string } | null;
  close: { outcome: string; stepName: string } | null;
};

type RecordRow = {
  id: string;
  pipeline: string;
  stage: string;
  step: string | null;
  furthestStep: string | null;
  closedReason: string | null;
  nextStep: string | null;
  nextStepDate: Date | null;
  lastTouchDate: Date | null;
  name: string;
  company: string | null;
  firstContactDate: Date | null;
  stageEnteredAt: Date;
  createdAt: Date;
};

export async function readTemplates(): Promise<Record<Pipeline, TemplateStep[]>> {
  const rows = await db.processStep.findMany({ orderBy: [{ pipeline: "asc" }, { position: "asc" }] });
  return {
    job: rows.some((row) => row.pipeline === "job") ? rows.filter((row) => row.pipeline === "job").map(toTemplate) : defaultTemplate("job"),
    fractional: rows.some((row) => row.pipeline === "fractional")
      ? rows.filter((row) => row.pipeline === "fractional").map(toTemplate)
      : defaultTemplate("fractional"),
  };
}

export async function loadJourneyView(recordId: string): Promise<JourneyView> {
  try {
    return await readJourney(recordId);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error(`journey: ${redactSecret(detail).slice(0, 300)}`);
    const record = await loadRecord(recordId).catch(() => null);
    if (!record) throw new Error(plainActionError(error, "Couldn't load the journey."));
    const template = defaultTemplate(pipelineOf(record.pipeline));
    const steps = presentSteps(template, [], toCard(record));
    return { steps: steps.map(toView), touches: [], rounds: [], followUp: null, close: closeOf(steps, record) };
  }
}

async function readJourney(recordId: string): Promise<JourneyView> {
  const record = await loadRecord(recordId);
  const template = await templateFor(record.pipeline);
  let stored = await db.journeyStep.findMany({ where: { recordId }, orderBy: { position: "asc" } });
  if (stored.length && isForeignJourney(record.pipeline, stored, await readTemplates())) {
    // Steps left over from a pipeline move made before moves rebuilt them.
    try {
      await remapJourneyToPipeline(recordId);
      stored = await db.journeyStep.findMany({ where: { recordId }, orderBy: { position: "asc" } });
    } catch (error) {
      console.error(`journey: could not rebuild steps after a pipeline move: ${error instanceof Error ? error.message.slice(0, 200) : "unknown"}`);
    }
  }
  const steps = presentSteps(template, stored.map(toState), toCard(record));
  const [touches, rounds, followUp] = await Promise.all([
    db.touch.findMany({ where: { recordId }, orderBy: { date: "desc" }, select: { id: true, date: true, channel: true, summary: true } }),
    db.interviewRound.findMany({
      where: { recordId },
      orderBy: { number: "asc" },
      select: { id: true, type: true, date: true, interviewer: true, questionsAsked: true, notes: true },
    }),
    followUpFor(record),
  ]);
  return {
    steps: steps.map(toView),
    touches: touches.filter((touch) => !isLogTouch(touch.summary)).map((touch) => ({
      id: touch.id,
      date: touch.date.toISOString(),
      channel: touch.channel,
      summary: touch.summary,
    })),
    rounds: rounds.map((round) => ({
      id: round.id,
      stepName: template.find((step) => step.label === roundLabel(round.type) || step.furthest === roundLabel(round.type))?.name ?? null,
      date: round.date?.toISOString() ?? null,
      interviewer: round.interviewer,
      questions: round.questionsAsked,
      notes: round.notes,
    })),
    followUp,
    close: closeOf(steps, record),
  };
}

export async function saveProcessSteps(
  pipeline: Pipeline,
  input: Array<{ name: string; stage: string; label: string; interview: boolean }>,
) {
  assertLocalWriteAllowed();
  const stages = stagesFor(pipeline);
  const steps = input.map((step) => ({
    name: step.name.trim(),
    stage: step.stage,
    label: step.label.trim(),
    interview: Boolean(step.interview),
  }));
  if (!steps.length || steps.some((step) => !step.name || !stages.includes(step.stage))) {
    throw new Error("Each step needs a name and a stage on this pipeline.");
  }
  await db.$transaction([
    db.processStep.deleteMany({ where: { pipeline } }),
    db.processStep.createMany({
      data: steps.map((step, position) => ({
        pipeline,
        position,
        name: step.name,
        stage: step.stage,
        label: step.label,
        furthest: furthestFor(step.stage, step.label, step.name),
        interview: step.interview,
      })),
    }),
  ]);
  refresh();
}

export async function completeJourneyStep(recordId: string, position: number, dateInput: string): Promise<JourneyPatch> {
  assertLocalWriteAllowed();
  const record = await loadRecord(recordId);
  const template = await templateFor(record.pipeline);
  const rows = await materialize(record, template);
  const row = rows.find((item) => item.position === position);
  if (!row || row.status !== "open") throw new Error("That step cannot be marked done");
  const date = torontoNoon(dateInput);
  await db.journeyStep.update({ where: { id: row.id }, data: { status: "done", doneAt: date } });
  const logTouch = recordsStepTouch(row.name);
  if (logTouch) {
    await db.touch.create({
      data: { recordId, date, channel: channelForStep(row), summary: row.name, direction: directionFor(channelForStep(row), row.name) },
    });
  }
  const steps = presentSteps(template, rows.map((item) => (item.id === row.id ? { ...toState(item), status: "done" as const, doneAt: date } : toState(item))), toCard(record));
  const next = nextOpenStep(steps, position);
  const stage = forwardStage(record.pipeline, record.stage, row.stage);
  const patch = await writeRecord(record, {
    stage,
    step: row.label || null,
    furthestStep: record.pipeline === "job" ? forwardStep(record.furthestStep, row.furthest || null) : record.furthestStep,
    closedReason: stage === "Discarded" || stage === "Lost" ? record.closedReason : null,
    nextStep: next?.name ?? null,
    nextStepDate: next?.plannedAt ?? null,
    lastTouchDate: logTouch ? bumpLastTouch(record.lastTouchDate, date) : record.lastTouchDate,
    stageEnteredAt: stage === record.stage ? undefined : new Date(),
  });
  refresh();
  return finish(record, patch, next?.interview && next.plannedAt ? { position: next.position, name: next.name, date: next.plannedAt.toISOString() } : null);
}

export async function skipJourneyStep(recordId: string, position: number): Promise<JourneyPatch> {
  assertLocalWriteAllowed();
  const record = await loadRecord(recordId);
  const template = await templateFor(record.pipeline);
  const rows = await materialize(record, template);
  const row = rows.find((item) => item.position === position);
  if (!row || row.status !== "open") throw new Error("That step cannot be skipped");
  await db.journeyStep.update({ where: { id: row.id }, data: { status: "skipped" } });
  const steps = presentSteps(template, rows.map((item) => (item.id === row.id ? { ...toState(item), status: "skipped" as const } : toState(item))), toCard(record));
  const next = nextOpenStep(steps, position);
  const patch = await writeRecord(record, {
    stage: forwardStage(record.pipeline, record.stage, next?.stage ?? record.stage),
    step: next?.label || null,
    furthestStep: record.furthestStep,
    closedReason: record.closedReason,
    nextStep: next?.name ?? null,
    nextStepDate: next?.plannedAt ?? null,
    lastTouchDate: record.lastTouchDate,
    stageEnteredAt: next && next.stage !== record.stage ? new Date() : undefined,
  });
  refresh();
  return finish(record, patch, null);
}

export async function focusJourneyStep(recordId: string, position: number, dateInput: string | null): Promise<JourneyPatch> {
  assertLocalWriteAllowed();
  const record = await loadRecord(recordId);
  const template = await templateFor(record.pipeline);
  const rows = await materialize(record, template);
  const row = rows.find((item) => item.position === position);
  if (!row) throw new Error("That step was not found");
  const plannedAt = dateInput ? torontoNoon(dateInput) : row.status === "open" ? row.plannedAt : null;
  const changes = new Map(focusJourneyChanges(rows, position).map((change) => [change.position, change]));
  await db.$transaction(async (tx) => {
    for (const item of rows) {
      const change = changes.get(item.position);
      if (!change) continue;
      await tx.journeyStep.update({
        where: { id: item.id },
        data: {
          status: change.status,
          doneAt: change.clearDone ? null : undefined,
          plannedAt: item.position === position ? plannedAt : change.clearPlan ? null : undefined,
        },
      });
    }
  });
  const patch = await writeRecord(record, {
    stage: forwardStage(record.pipeline, record.stage, row.stage),
    step: row.label || null,
    furthestStep: record.furthestStep,
    closedReason: record.closedReason,
    nextStep: row.name,
    nextStepDate: plannedAt,
    lastTouchDate: record.lastTouchDate,
    stageEnteredAt: row.stage === record.stage ? undefined : new Date(),
  });
  refresh();
  return finish(record, patch, null);
}

export async function planJourneyStep(recordId: string, position: number, dateInput: string, note: string): Promise<JourneyPatch> {
  assertLocalWriteAllowed();
  const record = await loadRecord(recordId);
  const template = await templateFor(record.pipeline);
  const rows = await materialize(record, template);
  const row = rows.find((item) => item.position === position);
  if (!row) throw new Error("That step was not found");
  const plannedAt = dateInput ? torontoNoon(dateInput) : null;
  await db.journeyStep.update({ where: { id: row.id }, data: { plannedAt, note: note.trim() || null } });
  const steps = presentSteps(template, rows.map(toState), toCard(record));
  const next = nextOpenStep(steps);
  const patch = await writeRecord(record, {
    stage: record.stage,
    step: record.step,
    furthestStep: record.furthestStep,
    closedReason: record.closedReason,
    nextStep: next?.position === position ? row.name : record.nextStep,
    nextStepDate: next?.position === position ? plannedAt : record.nextStepDate,
    lastTouchDate: record.lastTouchDate,
  });
  refresh();
  return finish(record, patch, null);
}

export async function addJourneyActivity(recordId: string, type: ActivityType, dateInput: string, summary: string): Promise<JourneyPatch> {
  assertLocalWriteAllowed();
  const text = summary.trim();
  if (!text) throw new Error("Add a line about what happened");
  const record = await loadRecord(recordId);
  const template = await templateFor(record.pipeline);
  const rows = await materialize(record, template);
  const date = torontoNoon(dateInput || torontoTodayInput());
  const channel = channelForActivity(type);
  await db.touch.create({ data: { recordId, date, channel, summary: text, direction: directionFor(channel, text) } });
  if (type === "Interview") {
    const steps = presentSteps(template, rows.map(toState), toCard(record));
    const current = steps.find((step) => step.current);
    const row = current ? rows.find((item) => item.position === current.position) : null;
    if (row) {
      const count = await db.interviewRound.count({ where: { recordId } });
      const round = await db.interviewRound.create({
        data: {
          recordId,
          number: count + 1,
          type: roundTypeForName(row.name),
          date,
          status: "done",
          notes: text,
        },
      });
      await db.journeyStep.update({ where: { id: row.id }, data: { roundId: round.id, note: row.note ?? text } });
    }
  }
  const patch = await writeRecord(record, {
    stage: record.stage,
    step: record.step,
    furthestStep: record.furthestStep,
    closedReason: record.closedReason,
    nextStep: record.nextStep,
    nextStepDate: record.nextStepDate,
    lastTouchDate: bumpLastTouch(record.lastTouchDate, date),
  });
  refresh();
  return finish(record, patch, null);
}

export async function addCustomJourneyStep(recordId: string, name: string): Promise<JourneyPatch> {
  assertLocalWriteAllowed();
  const text = name.trim();
  if (!text) throw new Error("Name the step");
  const record = await loadRecord(recordId);
  const template = await templateFor(record.pipeline);
  const rows = await materialize(record, template);
  const steps = presentSteps(template, rows.map(toState), toCard(record));
  const current = steps.find((step) => step.current);
  const at = current ? current.position + 1 : rows.length;
  const previous = steps.find((step) => step.position === at - 1) ?? steps.at(-1);
  await db.$transaction(async (tx) => {
    const later = rows.filter((row) => row.position >= at).sort((a, b) => b.position - a.position);
    for (const row of later) {
      await tx.journeyStep.update({ where: { id: row.id }, data: { position: row.position + 1 } });
    }
    await tx.journeyStep.create({
      data: {
        recordId,
        position: at,
        name: text,
        stage: previous?.stage ?? record.stage,
        label: "",
        furthest: "",
        interview: false,
        custom: true,
        status: "open",
      },
    });
  });
  refresh();
  return patchFrom(record, null);
}

export async function saveJourneyInterview(
  recordId: string,
  position: number,
  input: { interviewer: string; questions: string; prep: string; note: string; date: string },
): Promise<JourneyPatch> {
  assertLocalWriteAllowed();
  const record = await loadRecord(recordId);
  const rows = await materialize(record, await templateFor(record.pipeline));
  const row = rows.find((item) => item.position === position);
  if (!row) throw new Error("That step was not found");
  const plannedAt = input.date ? torontoNoon(input.date) : row.plannedAt;
  await db.journeyStep.update({
    where: { id: row.id },
    data: {
      interviewer: input.interviewer.trim() || null,
      questions: input.questions.trim() || null,
      prep: input.prep.trim() || null,
      note: input.note.trim() || null,
      plannedAt,
    },
  });
  if (row.roundId) {
    await db.interviewRound.update({
      where: { id: row.roundId },
      data: {
        interviewer: input.interviewer.trim() || null,
        questionsAsked: input.questions.trim() || null,
        notes: input.note.trim() || null,
        date: plannedAt,
      },
    });
  }
  const nextIsThis = record.nextStep === row.name;
  const patch = await writeRecord(record, {
    stage: record.stage,
    step: record.step,
    furthestStep: record.furthestStep,
    closedReason: record.closedReason,
    nextStep: record.nextStep,
    nextStepDate: nextIsThis ? plannedAt : record.nextStepDate,
    lastTouchDate: record.lastTouchDate,
  });
  refresh();
  return finish(record, patch, null);
}

export async function closeJourney(recordId: string, position: number, outcome: CloseOutcome): Promise<JourneyPatch> {
  assertLocalWriteAllowed();
  if (!isCloseOutcome(outcome)) throw new Error("Choose an outcome");
  const record = await loadRecord(recordId);
  const template = await templateFor(record.pipeline);
  const rows = await materialize(record, template);
  const row = rows.find((item) => item.position === position);
  if (!row) throw new Error("Choose the step where it ended");
  const date = torontoNoon(torontoTodayInput());
  const destination = closeDestination(record.pipeline, outcome);
  await db.$transaction(async (tx) => {
    for (const item of rows) {
      if (item.position <= position && item.status === "open") {
        await tx.journeyStep.update({ where: { id: item.id }, data: { status: "done", doneAt: item.doneAt ?? date } });
      }
    }
  });
  await db.touch.create({
    data: { recordId, date, channel: "other", summary: `Closed: ${outcome}`, direction: "out" },
  });
  const furthest = record.pipeline === "job" ? forwardStep(record.furthestStep, row.furthest || destination.step) : record.furthestStep;
  const patch = await writeRecord(record, {
    stage: destination.stage,
    step: destination.step,
    furthestStep: furthest,
    closedReason: destination.closedReason,
    nextStep: null,
    nextStepDate: null,
    lastTouchDate: bumpLastTouch(record.lastTouchDate, date),
    stageEnteredAt: new Date(),
  });
  refresh();
  return finish(record, patch, null);
}

export async function addJourneyCalendar(recordId: string, position: number): Promise<{ added: boolean }> {
  assertLocalWriteAllowed();
  const record = await loadRecord(recordId);
  const rows = await materialize(record, await templateFor(record.pipeline));
  const row = rows.find((item) => item.position === position);
  if (!row?.interview || !row.plannedAt) throw new Error("That interview needs a date first");
  const count = await db.interviewRound.count({ where: { recordId } });
  const round = await db.interviewRound.create({
    data: {
      recordId,
      number: count + 1,
      type: roundTypeForName(row.name),
      date: row.plannedAt,
      interviewer: row.interviewer,
      status: "scheduled",
      notes: row.note,
    },
  });
  await db.journeyStep.update({ where: { id: row.id }, data: { roundId: round.id } });
  const added = await syncInterviewRound(round.id).catch(() => false);
  refresh();
  return { added };
}

async function templateFor(pipeline: string): Promise<TemplateStep[]> {
  const templates = await readTemplates();
  return templates[pipelineOf(pipeline)];
}

async function loadRecord(id: string): Promise<RecordRow> {
  const record = await db.record.findUnique({
    where: { id },
    select: {
      id: true,
      pipeline: true,
      stage: true,
      step: true,
      furthestStep: true,
      closedReason: true,
      nextStep: true,
      nextStepDate: true,
      lastTouchDate: true,
      name: true,
      firstContactDate: true,
      stageEnteredAt: true,
      createdAt: true,
      org: true,
    },
  }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("Record not found");
  return record;
}

async function materialize(record: RecordRow, template: TemplateStep[]) {
  const existing = await db.journeyStep.findMany({ where: { recordId: record.id }, orderBy: { position: "asc" } });
  if (existing.length && isForeignJourney(record.pipeline, existing, await readTemplates())) {
    await replaceSteps(record.id, remapSteps(existing, template));
    return db.journeyStep.findMany({ where: { recordId: record.id }, orderBy: { position: "asc" } });
  }
  if (existing.length) return existing;
  const derived = deriveSteps(template, toCard(record));
  await db.journeyStep.createMany({
    data: derived.map((step) => ({
      recordId: record.id,
      templateId: step.templateId,
      position: step.position,
      name: step.name,
      stage: step.stage,
      label: step.label,
      furthest: step.furthest,
      interview: step.interview,
      custom: false,
      status: step.status,
    })),
  });
  return db.journeyStep.findMany({ where: { recordId: record.id }, orderBy: { position: "asc" } });
}

// After a pipeline move: rebuild the steps from the new pipeline's template,
// keep every step done under the same name, then tick through the stage.
export async function remapJourneyToPipeline(recordId: string): Promise<void> {
  const record = await loadRecord(recordId);
  const rows = await db.journeyStep.findMany({ where: { recordId }, orderBy: { position: "asc" } });
  if (rows.length) await replaceSteps(recordId, remapSteps(rows, await templateFor(record.pipeline)));
  await syncStepsToStage(recordId, record.stage);
}

async function replaceSteps(recordId: string, next: ReturnType<typeof remapSteps>): Promise<void> {
  await db.$transaction([
    db.journeyStep.deleteMany({ where: { recordId } }),
    db.journeyStep.createMany({ data: next.map((row) => ({ ...row, recordId })) }),
  ]);
}

export async function syncStepsToStage(recordId: string, stage: string): Promise<void> {
  const record = await loadRecord(recordId);
  const template = await templateFor(record.pipeline);
  const cutoff = tickThroughIndex(template, record.pipeline, stage);
  if (cutoff < 0) return;
  const rows = await materialize(record, template);
  const doneAt = new Date();
  for (const row of stepsToTick(template, record.pipeline, stage, rows)) {
    await db.journeyStep.update({ where: { id: row.id }, data: { status: "done", doneAt: row.doneAt ?? doneAt } });
  }
}

async function writeRecord(
  record: RecordRow,
  data: {
    stage: string;
    step: string | null;
    furthestStep: string | null;
    closedReason: string | null;
    nextStep: string | null;
    nextStepDate: Date | null;
    lastTouchDate: Date | null;
    stageEnteredAt?: Date;
  },
): Promise<Omit<JourneyPatch, "offerCalendar" | "movedStage">> {
  const closedReason = reasonFor(data.stage, data.closedReason);
  await db.record.update({
    where: { id: record.id },
    data: {
      stage: data.stage,
      step: data.step,
      furthestStep: data.furthestStep,
      closedReason,
      nextStep: data.nextStep,
      nextStepDate: data.nextStepDate,
      lastTouchDate: data.lastTouchDate ?? undefined,
      stageEnteredAt: data.stageEnteredAt,
    },
  });
  return {
    stage: data.stage,
    step: data.step,
    furthestStep: data.furthestStep,
    closedReason,
    nextStep: data.nextStep,
    nextStepDate: data.nextStepDate?.toISOString() ?? null,
    lastTouchDate: data.lastTouchDate?.toISOString() ?? record.lastTouchDate?.toISOString() ?? null,
  };
}

function reasonFor(stage: string, closedReason: string | null): string | null {
  if (stage !== "Discarded" && stage !== "Lost") return null;
  if (!closedReason) return null;
  const allowed =
    (CLOSED_REASONS as readonly string[]).includes(closedReason) ||
    (LOST_REASONS as readonly string[]).includes(closedReason) ||
    closedReason === "Declined offer" ||
    closedReason === "Rejected" ||
    closedReason === "Withdrew" ||
    closedReason === "Role closed";
  if (!allowed) throw new Error("That is not a close outcome");
  return closedReason;
}

function patchFrom(record: RecordRow, offerCalendar: JourneyPatch["offerCalendar"]): JourneyPatch {
  return {
    stage: record.stage,
    step: record.step,
    furthestStep: record.furthestStep,
    closedReason: record.closedReason,
    nextStep: record.nextStep,
    nextStepDate: record.nextStepDate?.toISOString() ?? null,
    lastTouchDate: record.lastTouchDate?.toISOString() ?? null,
    offerCalendar,
    movedStage: null,
  };
}

function finish(
  record: RecordRow,
  patch: Omit<JourneyPatch, "offerCalendar" | "movedStage">,
  offerCalendar: JourneyPatch["offerCalendar"],
): JourneyPatch {
  return { ...patch, offerCalendar, movedStage: patch.stage !== record.stage ? patch.stage : null };
}

async function followUpFor(record: RecordRow) {
  const [touches, rounds, contacts, rules, dismissals] = await Promise.all([
    db.touch.findMany({ where: { recordId: record.id }, select: { id: true, date: true, direction: true, summary: true } }),
    db.interviewRound.findMany({ where: { recordId: record.id }, select: { id: true, date: true, status: true } }),
    db.personLink
      .findMany({ where: { recordId: record.id }, select: { personId: true, outreachAt: true } })
      .then((links) => links.map((link) => ({ id: link.personId, sentAt: link.outreachAt }))),
    db.followUpRule.findMany({ where: { active: true } }),
    db.followUpDismissal.findMany({ where: { recordId: record.id } }),
  ]);
  const item = dueItems(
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
        touches: touches.map((touch) => ({
          id: touch.id,
          date: touch.date,
          direction: touch.direction === "in" ? ("in" as const) : ("out" as const),
          log: isLogTouch(touch.summary),
        })),
        rounds,
        contacts,
      },
    ],
    rules,
    dismissals,
  )[0];
  return item
    ? { recordId: item.recordId, ruleId: item.ruleId, basisKey: item.basisKey, why: item.why, due: item.due.toISOString() }
    : null;
}

function toTemplate(row: { id: string; position: number; name: string; stage: string; label: string; furthest: string; interview: boolean }): TemplateStep {
  return {
    id: row.id,
    position: row.position,
    name: row.name,
    stage: row.stage,
    label: row.label,
    furthest: row.furthest,
    interview: row.interview,
  };
}

function toState(row: {
  id: string;
  templateId: string | null;
  position: number;
  name: string;
  stage: string;
  label: string;
  furthest: string;
  interview: boolean;
  custom: boolean;
  status: string;
  doneAt: Date | null;
  plannedAt: Date | null;
  note: string | null;
  interviewer: string | null;
  questions: string | null;
  prep: string | null;
  roundId: string | null;
}): JourneyStepState {
  const status = row.status === "done" || row.status === "skipped" ? row.status : "open";
  return { ...row, status, current: false };
}

function toView(step: JourneyStepState): JourneyView["steps"][number] {
  return {
    position: step.position,
    name: step.name,
    stage: step.stage,
    custom: step.custom,
    interview: step.interview,
    status: step.status,
    current: step.current,
    doneAt: step.doneAt?.toISOString() ?? null,
    plannedAt: step.plannedAt?.toISOString() ?? null,
    note: step.note,
    interviewer: step.interviewer,
    questions: step.questions,
    prep: step.prep,
  };
}

function toCard(record: RecordRow): CardJourney {
  return {
    pipeline: record.pipeline,
    stage: record.stage,
    step: record.step,
    furthestStep: record.furthestStep,
    closedReason: record.closedReason,
    nextStep: record.nextStep,
  };
}

function closeOf(steps: JourneyStepState[], record: RecordRow): JourneyView["close"] {
  return closeEntry(steps, toCard(record));
}

function roundLabel(type: string): string {
  if (type === "recruiter") return "Screening";
  if (type === "hiring_manager" || type === "founder") return "Hiring manager";
  if (type === "case") return "Take home";
  if (type === "technical") return "Technical";
  if (type === "panel" || type === "onsite") return "Final round";
  return "";
}

function refresh() {
  revalidatePath("/");
  revalidatePath("/today");
  revalidatePath("/settings");
}
