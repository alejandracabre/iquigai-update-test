"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PIPELINES, stagesFor } from "@/lib/constants";
import { addTorontoDays, torontoNoon } from "@/lib/dates";
import { db } from "@/lib/db";
import { BASED_ON, GUARDS } from "@/lib/follow-ups";
import { syncFollowUpCalendar } from "@/lib/google-calendar";

const ruleSchema = z.object({
  id: z.string().trim().min(1).optional(),
  pipeline: z.enum(PIPELINES),
  stage: z.string().trim().min(1),
  step: z.string().trim().max(80).nullable().optional(),
  basedOn: z.enum(BASED_ON),
  days: z.number().int().min(0).max(365),
  message: z.string().trim().min(1).max(160),
  guard: z.enum(GUARDS).nullable(),
  active: z.boolean(),
});

const targetSchema = z.object({
  recordId: z.string().min(1),
  ruleId: z.string().min(1),
  basisKey: z.string().min(1).max(200),
});

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(1).max(400),
    auth: z.string().min(1).max(200),
  }),
});

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new Error(result.error.issues.map((issue) => issue.message).join("; "));
  return result.data;
}

function refresh() {
  revalidatePath("/");
  revalidatePath("/today");
  revalidatePath("/settings");
  revalidatePath("/performance");
}

export async function saveFollowUpRule(input: {
  id?: string;
  pipeline: string;
  stage: string;
  step?: string | null;
  basedOn: string;
  days: number;
  message: string;
  guard: string | null;
  active: boolean;
}) {
  const data = parse(ruleSchema, {
    ...input,
    step: input.step?.trim() ? input.step.trim() : null,
    guard: input.guard ? input.guard : null,
  });
  if (!stagesFor(data.pipeline).includes(data.stage)) throw new Error("Stage does not belong to this pipeline");
  const fields = {
    pipeline: data.pipeline,
    stage: data.stage,
    step: data.step,
    basedOn: data.basedOn,
    days: data.days,
    message: data.message,
    guard: data.guard,
    active: data.active,
  };
  if (data.id) {
    const existing = await db.followUpRule.findUnique({ where: { id: data.id } });
    if (!existing) throw new Error("Rule not found");
    await db.followUpRule.update({ where: { id: data.id }, data: fields });
  } else {
    await db.followUpRule.create({ data: fields });
  }
  refresh();
}

export async function setFollowUpRuleActive(id: string, active: boolean) {
  if (!id) throw new Error("Rule not found");
  await db.followUpRule.update({ where: { id }, data: { active } });
  refresh();
}

export async function completeFollowUp(input: z.input<typeof targetSchema>) {
  const data = parse(targetSchema, input);
  await db.followUpDismissal.upsert({
    where: { recordId_ruleId_basisKey: data },
    create: { ...data, doneAt: new Date(), snoozeUntil: null },
    update: { doneAt: new Date(), snoozeUntil: null },
  });
  refresh();
}

export async function snoozeFollowUp(input: z.input<typeof targetSchema> & { preset: "2" | "7" | "date"; date?: string }) {
  const data = parse(targetSchema, input);
  const until =
    input.preset === "2"
      ? addTorontoDays(new Date(), 2)
      : input.preset === "7"
        ? addTorontoDays(new Date(), 7)
        : dateOrThrow(input.date);
  await db.followUpDismissal.upsert({
    where: { recordId_ruleId_basisKey: data },
    create: { ...data, doneAt: null, snoozeUntil: until },
    update: { doneAt: null, snoozeUntil: until },
  });
  refresh();
}

export async function saveNotificationSettings(input: { morningDigest: boolean; interviewAlerts: boolean; followUpCalendar?: boolean }) {
  const morningDigest = Boolean(input.morningDigest);
  const interviewAlerts = Boolean(input.interviewAlerts);
  const current = await db.notificationSetting.findUnique({ where: { id: 1 } });
  const followUpCalendar = input.followUpCalendar === undefined ? (current?.followUpCalendar ?? true) : Boolean(input.followUpCalendar);
  await db.notificationSetting.upsert({
    where: { id: 1 },
    create: { id: 1, morningDigest, interviewAlerts, followUpCalendar },
    update: { morningDigest, interviewAlerts, followUpCalendar },
  });
  if (input.followUpCalendar !== undefined) {
    await syncFollowUpCalendar().catch(() => undefined);
  }
  revalidatePath("/settings");
}

export async function savePushSubscription(input: z.input<typeof subscriptionSchema>) {
  const data = parse(subscriptionSchema, input);
  await db.pushSubscription.upsert({
    where: { endpoint: data.endpoint },
    create: { endpoint: data.endpoint, p256dh: data.keys.p256dh, auth: data.keys.auth },
    update: { p256dh: data.keys.p256dh, auth: data.keys.auth },
  });
}

function dateOrThrow(value: string | undefined): Date {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Pick a date");
  return torontoNoon(value);
}
