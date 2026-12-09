import { Suspense } from "react";
import { connection } from "next/server";
import { formatInTimeZone } from "date-fns-tz";
import { AppHeader, MainNav } from "@/components/AppHeader";
import { PhoneNav } from "@/components/PhoneNav";
import { SuggestionInbox, type InboxItem, type InboxKind } from "@/components/SuggestionInbox";
import { TIMEZONE } from "@/lib/constants";
import { db } from "@/lib/db";
import { loadDue } from "@/lib/due";
import { googleConnected } from "@/lib/google";
import { pendingSuggestionCount } from "@/lib/inbox";
import { loadPipelineSettings } from "@/lib/pipeline-settings";
import { parseLeadReasons, sortQueueByScore } from "@/lib/lead-score";

const KINDS = new Set<InboxKind>(["new_lead", "move_card", "add_interview_round", "log_touch"]);

export default function Inbox() {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-ink-muted">Loading suggestions...</p>}>
      <InboxPage />
    </Suspense>
  );
}

async function InboxPage() {
  await connection();
  const [rows, connected, due, inboxCount, settings] = await Promise.all([
    db.suggestion.findMany({ where: { status: "pending" }, orderBy: { sourceDate: "desc" } }),
    googleConnected(),
    loadDue(),
    pendingSuggestionCount(),
    loadPipelineSettings(),
  ]);
  const items = sortQueueByScore(
    rows.flatMap((row) => {
      const item = toItem(row);
      if (!item) return [];
      if (!settings.secondEnabled && item.pipeline === "fractional") return [];
      return [item];
    }),
  );
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-4 px-4 pb-24 pt-4 md:pb-4">
      <AppHeader connected={connected} />
      <MainNav current="inbox" inboxCount={inboxCount} />
      <div>
        <h1 className="text-base font-semibold">Suggestions</h1>
        <p className="text-sm text-ink-muted">Mail and calendar ideas. Nothing changes until you accept one.</p>
      </div>
      <SuggestionInbox items={items} />
      <PhoneNav active="inbox" overdueCount={due.overdueCount} inboxCount={inboxCount} />
    </div>
  );
}

function toItem(row: {
  id: string;
  kind: string;
  payload: string;
  sourceSubject: string | null;
  sourceDate: Date | null;
  leadScore: number | null;
  leadVerdict: string | null;
  leadReasons: string;
  leadConfidence: string | null;
}): InboxItem | null {
  if (!KINDS.has(row.kind as InboxKind)) return null;
  const payload = readPayload(row.payload);
  const company = payload.company || row.sourceSubject || "Suggestion";
  const when = row.sourceDate ? formatInTimeZone(row.sourceDate, TIMEZONE, "MMM d, h:mm a") : "Date not set";
  const summary =
    row.kind === "move_card"
      ? `Move to ${payload.stage || "the next column"}${payload.closedReason ? `, ${payload.closedReason}` : ""}`
      : row.kind === "new_lead"
        ? payload.role || row.sourceSubject || "Create a lead"
        : row.kind === "log_touch"
          ? payload.summary || row.sourceSubject || "Log the email"
          : row.sourceSubject || "Add a round";
  return {
    id: row.id,
    kind: row.kind as InboxKind,
    company,
    summary,
    when,
    quote: payload.quote || "",
    pipeline: payload.pipeline === "fractional" ? "fractional" : "job",
    role: payload.role || "",
    stage: payload.stage || "",
    closedReason: payload.closedReason || (payload.pipeline === "fractional" ? "Not a fit" : "Rejected"),
    interviewer: payload.interviewer || "",
    leadScore: row.leadScore,
    leadVerdict: row.leadVerdict,
    leadReasons: parseLeadReasons(row.leadReasons),
    leadConfidence: row.leadConfidence,
  };
}

function readPayload(raw: string): Record<string, string> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}
