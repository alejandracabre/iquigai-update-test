import { existsSync } from "node:fs";
import { config } from "dotenv";

if (existsSync(".env.local")) config({ path: ".env.local" });

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Preview failed";
  console.error(message.includes("postgres://") ? "Preview failed" : message);
  process.exit(1);
});

async function main() {
  const { databaseHost, isProductionDatabase } = await import("../src/lib/database-host");
  const host = databaseHost() ?? "missing";
  const production = isProductionDatabase(host === "missing" ? null : host);
  console.info(`database host: ${host}${production ? " PRODUCTION" : ""}`);
  console.info("read only: suggestions will not be saved");

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY is not set, so mail cannot be classified.");
    process.exit(1);
  }

  const { googleAccessToken } = await import("../src/lib/google-auth");
  const token = await googleAccessToken({ refresh: false });
  if (!token) {
    console.error("The Google access token is missing or expired. Refreshing it would write the token row, so this preview stopped.");
    process.exit(1);
  }

  const { gmailAddress, listThreadIds, loadThread } = await import("../src/lib/gmail-api");
  const { classifyMail } = await import("../src/lib/gmail-ai");
  const { gmailSearchQuery, matchGmailRecord, planGmailSuggestion } = await import("../src/lib/gmail-plan");
  const { parseAliases } = await import("../src/lib/aliases");
  const { db } = await import("../src/lib/db");
  const { cardView } = await import("../src/lib/company-store");

  const me = await gmailAddress(token);
  const threadIds = await listThreadIds(token, gmailSearchQuery(null), 40);
  const [records, contacts] = await Promise.all([
    db.record.findMany({
      select: { id: true, pipeline: true, stage: true, name: true, org: true },
    }).then((rows) => rows.map(cardView)),
    db.contact.findMany({ select: { email: true, recordId: true } }),
  ]);
  const cards = records.map((record) => ({
    id: record.id,
    pipeline: record.pipeline === "fractional" ? ("fractional" as const) : ("job" as const),
    stage: record.stage,
    company: record.company,
    name: record.name,
    aliases: parseAliases(record.aliases),
    website: record.website,
  }));

  const samples: string[] = [];
  let scanned = 0;
  for (const threadId of threadIds) {
    if (samples.length >= 10) break;
    scanned += 1;
    const thread = await loadThread(token, threadId, me);
    if (!thread || thread.own) continue;
    const classified = await classifyMail(thread);
    const match = matchGmailRecord(
      { fromEmail: thread.fromEmail, text: `${thread.fromName}\n${thread.subject}\n${thread.snippet}\n${classified.company ?? ""}` },
      cards,
      contacts,
    );
    const planned = planGmailSuggestion(thread, classified, match);
    if (!planned) continue;
    const quote = (planned.payload.quote || thread.quote).replace(/\s+/g, " ").slice(0, 140);
    samples.push(
      [
        `${samples.length + 1}. ${label(planned.kind)} · ${planned.payload.company || thread.fromName}`,
        `   ${classified.category.replaceAll("_", " ")}`,
        `   ${thread.subject || "(no subject)"}`,
        quote ? `   ${quote}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  await db.$disconnect();
  if (!samples.length) {
    console.info(`No suggestions in the first ${scanned} threads.`);
    return;
  }
  console.info("");
  for (const sample of samples) console.info(`${sample}\n`);
  console.info(`${samples.length} suggestion${samples.length === 1 ? "" : "s"} from ${scanned} threads. Nothing was saved.`);
}

function label(kind: string): string {
  if (kind === "new_lead") return "New lead";
  if (kind === "move_card") return "Move card";
  if (kind === "add_interview_round") return "Add interview round";
  return "Log touch";
}
