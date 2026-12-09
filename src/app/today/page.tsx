import { Suspense } from "react";
import { connection } from "next/server";
import { AppHeader, MainNav } from "@/components/AppHeader";
import { PhoneNav } from "@/components/PhoneNav";
import { googleConnected } from "@/lib/google";
import { TodayList } from "@/components/TodayList";
import { formatDisplayDate } from "@/lib/dates";
import { loadDue } from "@/lib/due";
import { RoleAlerts } from "@/components/RoleAlerts";
import { openRoleAlerts } from "@/lib/roles-store";
import { pendingSuggestionCount } from "@/lib/inbox";
import { loadPipelineSettings } from "@/lib/pipeline-settings";

export default function Today() {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-ink-muted">Loading today...</p>}>
      <TodayPage />
    </Suspense>
  );
}

async function TodayPage() {
  await connection();
  const [due, connected, inboxCount, roles, settings] = await Promise.all([
    loadDue(),
    googleConnected(),
    pendingSuggestionCount(),
    openRoleAlerts(),
    loadPipelineSettings(),
  ]);
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-4 px-4 pb-24 pt-4 md:pb-4">
      <AppHeader connected={connected} />
      <MainNav current="today" inboxCount={inboxCount} />
      <RoleAlerts items={roles} />
      <TodayList
        items={due.items.map((item) => ({
          recordId: item.recordId,
          ruleId: item.ruleId,
          basisKey: item.basisKey,
          company: item.company,
          pipelineName: item.pipeline === "fractional" ? settings.fractional : settings.job,
          why: item.why,
          dueLabel: formatDisplayDate(item.due),
          bucket: item.bucket,
        }))}
      />
      <PhoneNav active="today" overdueCount={due.overdueCount} inboxCount={inboxCount} />
    </div>
  );
}
