import { db } from "@/lib/db";
import { csvTable, exclusionNote, jsonTable, scrubSecrets, storeZip } from "@/lib/zip-store";

const TABLES = [
  ["companies", () => db.company.findMany()],
  ["records", () => db.record.findMany()],
  ["drafts", () => db.draft.findMany()],
  ["job-descriptions", () => db.jobDescription.findMany()],
  ["role-alerts", () => db.roleAlert.findMany()],
  ["process-steps", () => db.processStep.findMany()],
  ["journey-steps", () => db.journeyStep.findMany()],
  ["touches", () => db.touch.findMany()],
  ["contacts", () => db.contact.findMany()],
  ["people", () => db.person.findMany()],
  ["person-links", () => db.personLink.findMany()],
  ["suggestions", () => db.suggestion.findMany()],
  ["sync-state", () => db.syncState.findMany()],
  ["calendar-follow-ups", () => db.calendarFollowUp.findMany()],
  ["interview-rounds", () => db.interviewRound.findMany()],
  ["tasks", () => db.task.findMany()],
  ["offers", () => db.offer.findMany()],
  ["stories", () => db.story.findMany()],
  ["questions", () => db.question.findMany()],
  ["follow-up-rules", () => db.followUpRule.findMany()],
  ["follow-up-dismissals", () => db.followUpDismissal.findMany()],
  ["notification-settings", () => db.notificationSetting.findMany()],
  ["ai-settings", () => db.aiSetting.findMany()],
  ["ai-runs", () => db.aiRun.findMany()],
  ["merge-logs", () => db.mergeLog.findMany()],
  ["duplicate-dismissals", () => db.duplicateDismissal.findMany()],
  ["push-subscriptions", () => db.pushSubscription.findMany()],
  ["master-cvs", () => db.masterCv.findMany()],
] as const;

export async function buildBackupZip(now = new Date()): Promise<Uint8Array> {
  const files: { name: string; data: Uint8Array }[] = [];
  const removed = new Set<string>();
  for (const [name, load] of TABLES) {
    const loaded = (await load()) as Record<string, unknown>[];
    const scrubbed = scrubSecrets(loaded);
    for (const field of scrubbed.fields) removed.add(field);
    files.push({ name: `${name}.json`, data: text(jsonTable(scrubbed.rows)) });
    files.push({ name: `${name}.csv`, data: text(csvTable(scrubbed.rows)) });
  }
  files.push({ name: "EXCLUDED.txt", data: text(exclusionNote([...removed].sort())) });
  return storeZip(files, now);
}

export async function databaseSizeBytes(): Promise<number | null> {
  try {
    const rows = await db.$queryRaw<{ bytes: bigint }[]>`SELECT pg_database_size(current_database()) AS bytes`;
    const bytes = rows[0]?.bytes;
    return typeof bytes === "bigint" ? Number(bytes) : null;
  } catch {
    return null;
  }
}

function text(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}
