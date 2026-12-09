"use server";

import { revalidatePath } from "next/cache";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { previewLeadRescore as preview, rescoreExistingLeads } from "@/lib/lead-score-store";

export async function previewLeadRescore() {
  return preview();
}

export async function runLeadRescore() {
  assertLocalWriteAllowed();
  const previewNow = await preview();
  if (previewNow.blocked) throw new Error(previewNow.blocked);
  const result = await rescoreExistingLeads();
  revalidatePath("/");
  revalidatePath("/inbox");
  revalidatePath("/performance");
  revalidatePath("/settings");
  return result;
}
