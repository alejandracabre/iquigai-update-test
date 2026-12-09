import { cache } from "react";

export const DEFAULT_JOB_NAME = "Job search";
export const DEFAULT_FRACTIONAL_NAME = "Freelance & consulting";

export type PipelineSettings = {
  job: string;
  fractional: string;
  secondEnabled: boolean;
};

type PipelineRow = { jobName: string; fractionalName: string; secondEnabled: boolean } | null;

export function resolvePipelineSettings(row: PipelineRow, env: Record<string, string | undefined> = process.env): PipelineSettings {
  const fallback = env.CRM_PIPELINE_FRACTIONAL?.trim() || DEFAULT_FRACTIONAL_NAME;
  return {
    job: row?.jobName.trim() || DEFAULT_JOB_NAME,
    fractional: row?.fractionalName.trim() || fallback,
    secondEnabled: row?.secondEnabled ?? true,
  };
}

export function dueDigestText(count: number, pipelines: string[], labels: Pick<PipelineSettings, "job" | "fractional">): string {
  const names = [...new Set(pipelines.map((pipeline) => (pipeline === "fractional" ? labels.fractional : labels.job)))];
  const where = names.length ? names.join(" and ") : labels.job;
  const things = count === 1 ? "1 thing due" : `${count} things due`;
  return `${things} in ${where}`;
}

export function payloadUsesFractional(payload: string): boolean {
  try {
    const parsed = JSON.parse(payload) as { pipeline?: unknown };
    return parsed?.pipeline === "fractional";
  } catch {
    return false;
  }
}

export const loadPipelineSettings = cache(async (): Promise<PipelineSettings> => {
  try {
    const { db } = await import("@/lib/db");
    const row = await db.pipelineSetting.findUnique({ where: { id: 1 } });
    return resolvePipelineSettings(row);
  } catch {
    return resolvePipelineSettings(null);
  }
});
