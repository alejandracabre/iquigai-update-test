import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { AppHeader, MainNav } from "@/components/AppHeader";
import { PeopleView } from "@/components/PeopleView";
import { PhoneNav } from "@/components/PhoneNav";
import { formatDisplayDate } from "@/lib/dates";
import { pendingSuggestionCount } from "@/lib/inbox";
import { listPeople, listPersonSuggestions } from "@/lib/people-store";
import { loadPipelineSettings } from "@/lib/pipeline-settings";

export const metadata: Metadata = { title: "Contacts" };

export default function People() {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-ink-muted">Loading contacts...</p>}>
      <PeoplePage />
    </Suspense>
  );
}

async function PeoplePage() {
  await connection();
  const [people, suggestions, inboxCount, settings] = await Promise.all([listPeople(), listPersonSuggestions(), pendingSuggestionCount(), loadPipelineSettings()]);
  const label = (iso: string | null) => (iso ? formatDisplayDate(new Date(iso)) : null);
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-4 px-4 pb-24 pt-4 md:pb-4">
      <AppHeader current="people" inboxCount={inboxCount} />
      <MainNav current="people" inboxCount={inboxCount} />
      <PeopleView
        people={people.map((person) => ({
          ...person,
          lastTouchLabel: label(person.lastTouch),
          nextStepDateLabel: label(person.nextStepDate),
        }))}
        suggestions={suggestions}
        pipelines={settings.secondEnabled ? [{ key: "job", label: settings.job }, { key: "fractional", label: settings.fractional }] : []}
      />
      <PhoneNav active={null} inboxCount={inboxCount} />
    </div>
  );
}
