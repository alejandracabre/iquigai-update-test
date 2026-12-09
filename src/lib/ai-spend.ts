import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { quoteFromSpend, type AiKind, type AiQuote } from "@/lib/ai-prices";
import { TIMEZONE } from "@/lib/constants";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { db } from "@/lib/db";

export function monthStart(now = new Date()): Date {
  const month = formatInTimeZone(now, TIMEZONE, "yyyy-MM");
  return fromZonedTime(`${month}-01T00:00:00`, TIMEZONE);
}

export async function monthSpend(now = new Date()): Promise<{ spent: number; limit: number }> {
  const [setting, aggregate] = await Promise.all([
    db.aiSetting.findUnique({ where: { id: 1 } }),
    db.aiRun.aggregate({ where: { createdAt: { gte: monthStart(now) } }, _sum: { costUsd: true } }),
  ]);
  return { spent: aggregate._sum.costUsd ?? 0, limit: setting?.monthlyLimit ?? 10 };
}

export async function quoteAiSpend(kind: AiKind, count: number, now = new Date()): Promise<AiQuote> {
  const spend = await monthSpend(now);
  return quoteFromSpend(kind, count, spend.spent, spend.limit);
}

export async function recordAiRun(input: { id?: string | null; kind: string; items: number; costUsd: number; note?: string | null }): Promise<string> {
  assertLocalWriteAllowed();
  if (input.id) {
    await db.aiRun.update({
      where: { id: input.id },
      data: { items: input.items, costUsd: input.costUsd, note: input.note ?? undefined },
    });
    return input.id;
  }
  const row = await db.aiRun.create({
    data: { kind: input.kind, items: input.items, costUsd: input.costUsd, note: input.note ?? null },
  });
  return row.id;
}
