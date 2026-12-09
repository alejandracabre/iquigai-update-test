import { db } from "@/lib/db";
import { loadPipelineSettings, payloadUsesFractional } from "@/lib/pipeline-settings";

export async function pendingSuggestionCount() {
  const settings = await loadPipelineSettings();
  if (settings.secondEnabled) return db.suggestion.count({ where: { status: "pending" } });
  const rows = await db.suggestion.findMany({ where: { status: "pending" }, select: { payload: true } });
  return rows.filter((row) => !payloadUsesFractional(row.payload)).length;
}
