import { db } from "@/lib/db";
import { dueItems, overdueIds, type Direction, type FollowRecord } from "@/lib/follow-ups";
import { loadPipelineSettings } from "@/lib/pipeline-settings";

export async function loadDue(now = new Date()) {
  const settings = await loadPipelineSettings();
  const [records, rules, dismissals] = await Promise.all([
    db.record.findMany({
      where: {
        stage: { notIn: ["Discarded", "Closed", "Lost"] },
        ...(settings.secondEnabled ? {} : { pipeline: { not: "fractional" } }),
      },
      select: {
        id: true,
        pipeline: true,
        stage: true,
        step: true,
        name: true,
        company: true,
        firstContactDate: true,
        stageEnteredAt: true,
        nextStepDate: true,
        createdAt: true,
        touches: { select: { id: true, date: true, direction: true, summary: true } },
        interviewRounds: { select: { id: true, date: true, status: true } },
        contacts: { select: { id: true, sentAt: true } },
      },
    }),
    db.followUpRule.findMany({ where: { active: true } }),
    db.followUpDismissal.findMany({
      select: { recordId: true, ruleId: true, basisKey: true, doneAt: true, snoozeUntil: true },
    }),
  ]);

  const items = dueItems(records.map(toFollow), rules, dismissals, now);
  return {
    items,
    overdueCount: items.filter((item) => item.bucket === "overdue").length,
    overdueIds: overdueIds(items),
  };
}

function toFollow(record: {
  id: string;
  pipeline: string;
  stage: string;
  step: string | null;
  name: string;
  company: string | null;
  firstContactDate: Date | null;
  stageEnteredAt: Date;
  nextStepDate: Date | null;
  createdAt: Date;
  touches: { id: string; date: Date; direction: string; summary: string }[];
  interviewRounds: FollowRecord["rounds"];
  contacts: FollowRecord["contacts"];
}): FollowRecord {
  return {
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
      direction: asDirection(touch.direction),
      log: touch.summary.startsWith("Moved from "),
    })),
    rounds: record.interviewRounds,
    contacts: record.contacts,
  };
}

function asDirection(value: string): Direction {
  return value === "in" ? "in" : "out";
}
