"use server";

import { revalidatePath } from "next/cache";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { cardView, createCard, dropEmptyCompanies } from "@/lib/company-store";
import { db } from "@/lib/db";
import { DEMO_CARDS, demoKey } from "@/lib/demo-cards";
import { DEFAULT_FRACTIONAL_NAME, DEFAULT_JOB_NAME, resolvePipelineSettings } from "@/lib/pipeline-settings";

function refresh() {
  revalidatePath("/");
  revalidatePath("/today");
  revalidatePath("/inbox");
  revalidatePath("/performance");
  revalidatePath("/settings");
}

function cleanName(value: string, fallback: string): string {
  const name = value.replace(/\s+/g, " ").trim();
  if (name.includes("—")) throw new Error("Use a hyphen, not an em dash.");
  if (name.length > 60) throw new Error("Keep a pipeline name to 60 characters.");
  return name || fallback;
}

export async function savePipelineSettings(input: { jobName: string; fractionalName: string; secondEnabled: boolean }) {
  assertLocalWriteAllowed();
  const fallback = resolvePipelineSettings(null);
  const jobName = cleanName(input.jobName, DEFAULT_JOB_NAME);
  const fractionalName = cleanName(input.fractionalName, fallback.fractional || DEFAULT_FRACTIONAL_NAME);
  await db.pipelineSetting.upsert({
    where: { id: 1 },
    create: { id: 1, jobName, fractionalName, secondEnabled: Boolean(input.secondEnabled) },
    update: { jobName, fractionalName, secondEnabled: Boolean(input.secondEnabled) },
  });
  refresh();
}

export async function addDemoCards(): Promise<string> {
  assertLocalWriteAllowed();
  const existing = await db.record.findMany({ where: { demo: true }, select: { pipeline: true, org: true } }).then((rows) => rows.map(cardView));
  const have = new Set(existing.map((row) => demoKey({ pipeline: row.pipeline === "fractional" ? "fractional" : "job", company: row.company ?? "" })));
  const missing = DEMO_CARDS.filter((card) => !have.has(demoKey(card)));
  if (missing.length === 0) return "Demo cards are already on the board.";
  for (const card of missing) {
    await createCard({
      pipeline: card.pipeline,
      stage: card.stage,
      name: card.name,
      company: card.company,
      role: card.role,
      notes: card.notes,
      source: "demo",
      demo: true,
    });
  }
  refresh();
  return missing.length === 1 ? "Added 1 demo card." : `Added ${missing.length} demo cards.`;
}

export async function deleteDemoCards(): Promise<string> {
  assertLocalWriteAllowed();
  const companies = await db.record.findMany({ where: { demo: true }, select: { companyId: true } });
  const removed = await db.record.deleteMany({ where: { demo: true } });
  await dropEmptyCompanies([...new Set(companies.map((row) => row.companyId))]);
  refresh();
  if (removed.count === 0) return "No demo cards to delete.";
  return removed.count === 1 ? "Deleted 1 demo card." : `Deleted ${removed.count} demo cards.`;
}
