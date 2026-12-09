"use server";

import { revalidatePath } from "next/cache";
import { isAiKind, type AiQuote } from "@/lib/ai-prices";
import { quoteAiSpend } from "@/lib/ai-spend";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { db } from "@/lib/db";

export async function getAiQuote(kind: string, count: number): Promise<AiQuote> {
  if (!isAiKind(kind)) throw new Error("Unknown AI action");
  const safe = Math.max(0, Math.min(500, Math.floor(count)));
  return quoteAiSpend(kind, safe);
}

export async function saveAiLimit(limit: number): Promise<void> {
  assertLocalWriteAllowed();
  if (!Number.isFinite(limit) || limit < 0 || limit > 1000) throw new Error("Enter a monthly limit from $0 to $1000.");
  await db.aiSetting.upsert({
    where: { id: 1 },
    create: { id: 1, monthlyLimit: limit },
    update: { monthlyLimit: limit },
  });
  revalidatePath("/settings");
}
