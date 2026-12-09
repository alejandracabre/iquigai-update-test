import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { AppHeader, MainNav } from "@/components/AppHeader";
import { PersonDetail } from "@/components/PersonDetail";
import { PhoneNav } from "@/components/PhoneNav";
import { formatDisplayDate, torontoTodayInput } from "@/lib/dates";
import { cardView } from "@/lib/company-store";
import { db } from "@/lib/db";
import { pendingSuggestionCount } from "@/lib/inbox";
import { companyOptions, getPerson } from "@/lib/people-store";
import { loadPipelineSettings } from "@/lib/pipeline-settings";

export const metadata: Metadata = { title: "Contact" };

export default function PersonRoute({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-ink-muted">Loading...</p>}>
      <PersonPage params={params} />
    </Suspense>
  );
}

async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const [person, inboxCount, settings, records, companies] = await Promise.all([
    getPerson(id),
    pendingSuggestionCount(),
    loadPipelineSettings(),
    db.record.findMany({ where: { demo: false }, select: { id: true, name: true, pipeline: true , org: true }, orderBy: { org: { name: "asc" } } }).then((rows) => rows.map(cardView)),
    companyOptions(),
  ]);
  if (!person) notFound();
  const label = (iso: string | null) => (iso ? formatDisplayDate(new Date(iso)) : null);
  const pipelineName = (key: string) => (key === "fractional" ? settings.fractional : settings.job);
  const linked = new Set(person.links.map((link) => link.record.id));
  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-1 flex-col gap-4 px-4 pb-24 pt-4 md:pb-4">
      <AppHeader current="people" inboxCount={inboxCount} />
      <MainNav current="people" inboxCount={inboxCount} />
      <PersonDetail
        person={{
          ...person,
          nextStepDate: person.nextStepDate ? torontoTodayInput(new Date(person.nextStepDate)) : "",
          lastTouchLabel: label(person.lastTouch),
        }}
        links={person.links.map((link) => ({
          id: link.id,
          role: link.role,
          outreachLabel: label(link.outreachAt),
          record: {
            id: link.record.id,
            name: link.record.company || link.record.name,
            pipeline: pipelineName(link.record.pipeline),
            stage: link.record.step ? `${link.record.stage} · ${link.record.step}` : link.record.stage,
          },
        }))}
        history={person.history.map((item) => ({ ...item, dateLabel: label(item.date) ?? "" }))}
        cards={records
          .filter((record) => !linked.has(record.id))
          .map((record) => ({ id: record.id, name: record.company || record.name, pipeline: pipelineName(record.pipeline) }))}
        companies={companies}
      />
      <PhoneNav active={null} inboxCount={inboxCount} />
    </div>
  );
}
