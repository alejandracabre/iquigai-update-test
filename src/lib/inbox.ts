import { db } from "@/lib/db";
import { loadPipelineSettings, payloadUsesFractional } from "@/lib/pipeline-settings";

export async function pendingSuggestionCount() {
  const settings = await loadPipelineSettings();
  // People suggestions wait on the People tab, not in the Inbox.
  const where = { status: "pending", kind: { not: "add_person" } };
  if (settings.secondEnabled) return db.suggestion.count({ where });
  const rows = await db.suggestion.findMany({ where, select: { payload: true } });
  return rows.filter((row) => !payloadUsesFractional(row.payload)).length;
}
