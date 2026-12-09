"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { undoPipelineMove } from "@/app/actions/records";
import Link from "next/link";
import { FunnelChart, Histogram, OutcomesChart, SourceChart, WeekChart } from "@/components/MetricCharts";
import { Gantt } from "@/components/Gantt";
import { RecordDrawer } from "@/components/RecordDrawer";
import { JourneyFlowVertical } from "@/components/JourneyFlowVertical";
import { PhoneNav } from "@/components/PhoneNav";
import { AppHeader, MainNav } from "@/components/AppHeader";
import type { BoardCard } from "@/lib/board";
import { drawerBottomReserve, drawerPhoneNow, subscribeDrawerPhone, toastSpot, toastSpotClass } from "@/lib/toast-rules";
import { usePipelineLabels, useSecondPipeline } from "@/components/PipelineProvider";
import { moveDestinationLabel, type PipelineUndo } from "@/lib/pipeline-move";
import type { QualityReport } from "@/lib/lead-score";
import type { CountRow, GanttBar, JourneyModel, RangeKey, SourceRow, WeekRow } from "@/lib/metrics";

type Track = "job" | "fractional";

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "all", label: "All time" },
  { key: "90", label: "Last 90 days" },
  { key: "30", label: "Last 30 days" },
];

export function PerformanceView({
  track,
  range,
  cards,
  kpis,
  journey,
  funnel,
  outcomes,
  weeks,
  sources,
  replyDays,
  lost,
  bars,
  today,
  takeaways,
  overdueCount = 0,
  inboxCount = 0,
  quality,
}: {
  track: Track;
  range: RangeKey;
  cards: BoardCard[];
  kpis: { label: string; value: string; detail?: string; hint?: string }[];
  journey: JourneyModel;
  funnel: CountRow[];
  outcomes: CountRow[] | null;
  weeks: WeekRow[];
  sources: SourceRow[] | null;
  replyDays: CountRow[];
  lost: CountRow[] | null;
  bars: GanttBar[];
  today: string;
  takeaways: Record<string, string>;
  overdueCount?: number;
  inboxCount?: number;
  quality: QualityReport;
}) {
  const labels = usePipelineLabels();
  const second = useSecondPipeline();
  const [rows, setRows] = useState(cards);
  // A refresh (for example after the open card changed elsewhere) brings new cards.
  const [seenCards, setSeenCards] = useState(cards);
  if (cards !== seenCards) {
    setSeenCards(cards);
    setRows(cards);
  }
  const [openId, setOpenId] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<{ message: string; undo: PipelineUndo; previous: BoardCard[]; moved: BoardCard[] } | null>(null);
  const open = rows.find((card) => card.id === openId) ?? null;
  const router = useRouter();
  const drawerPhone = useSyncExternalStore(subscribeDrawerPhone, drawerPhoneNow, () => false);

  useEffect(() => {
    if (!undoToast) return;
    const timer = window.setTimeout(() => setUndoToast(null), 10000);
    return () => window.clearTimeout(timer);
  }, [undoToast]);

  function onMoved(next: BoardCard, undo: PipelineUndo) {
    const previous = rows;
    const moved = rows.map((item) => (item.id === next.id ? next : item));
    setRows(moved);
    // The card stays open and its header shows the new pipeline.
    setUndoToast({ message: `Moved to ${moveDestinationLabel(next.pipeline, labels)}`, undo, previous, moved });
  }

  async function undoLastMove() {
    const current = undoToast;
    if (!current) return;
    setUndoToast(null);
    setRows(current.previous);
    try {
      await undoPipelineMove(current.undo);
    } catch {
      setRows(current.moved);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-4 px-4 pb-24 pt-4 md:pb-4">
      <AppHeader current="performance" inboxCount={inboxCount} />
      <MainNav current="performance" inboxCount={inboxCount} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2" role="tablist" aria-label="Performance track">
          <TrackLink track="job" current={track} range={range} label={labels.job} />
          {second ? <TrackLink track="fractional" current={track} range={range} label={labels.fractional} /> : null}
        </div>
        <div className="flex gap-2" role="group" aria-label="Date range">
          {RANGES.map((item) => (
            <Link
              key={item.key}
              href={`/performance?track=${track}&range=${item.key}`}
              aria-current={range === item.key ? "true" : undefined}
              className={`rounded-lg px-3 py-1.5 text-sm ${range === item.key ? "bg-accent text-on-accent" : "border border-line text-ink hover:border-accent"}`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpis.map((item) => (
          <div key={item.label} className="rounded-lg border border-line bg-card p-4">
            <p className="text-xs text-ink-muted" title={item.hint}>{item.label}</p>
            <p className="mt-1 text-2xl font-semibold text-ink" title={item.hint}>{item.value}</p>
            {item.detail ? <p className="mt-1 text-xs text-ink-muted">{item.detail}</p> : null}
          </div>
        ))}
      </div>
      <section className="rounded-lg border border-line bg-card p-4">
        <h2 className="text-base font-semibold text-ink">Lead quality</h2>
        {quality.sources.length === 0 ? <p className="mt-1 text-sm text-ink-muted">No verdicts yet.</p> : null}
        <ul className="mt-1 flex flex-col gap-1 text-sm">
          {quality.sources.map((row) => (
            <li key={row.source}>
              {row.source}: {row.percent}% good ({row.good} of {row.total})
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-ink-muted">Agent accuracy, last 30 days: {accuracyLine(quality.last30)}</p>
        <p className="text-sm text-ink-muted">Agent accuracy, last 90 days: {accuracyLine(quality.last90)}</p>
      </section>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Funnel" takeaway={takeaways.funnel}>
          <FunnelChart rows={funnel} />
        </ChartCard>
        {outcomes ? (
          <ChartCard title="Outcomes" takeaway={takeaways.outcomes ?? ""}>
            <OutcomesChart rows={outcomes} />
          </ChartCard>
        ) : null}
        <ChartCard title={track === "job" ? "Applications per week" : "Outreach per week"} takeaway={takeaways.weeks}>
          <WeekChart rows={weeks} countLabel={track === "job" ? "Applications" : "Outreach"} lineLabel="Replies" />
        </ChartCard>
        {sources ? (
          <ChartCard title="Sources" takeaway={takeaways.sources ?? ""}>
            <SourceChart rows={sources} />
          </ChartCard>
        ) : null}
        <ChartCard title="Days to first reply" takeaway={takeaways.reply}>
          <Histogram rows={replyDays} />
        </ChartCard>
        {lost ? (
          <ChartCard title="Lost reasons" takeaway={takeaways.lost ?? ""}>
            <Histogram rows={lost} />
          </ChartCard>
        ) : null}
        <ChartCard title="Timeline" takeaway={takeaways.gantt} wide>
          <Gantt bars={bars} today={today} onOpen={setOpenId} />
        </ChartCard>
        <ChartCard title="Flow" takeaway={takeaways.flow} wide>
          <JourneyFlowVertical model={journey} onOpen={setOpenId} />
        </ChartCard>
      </div>
      {open ? (
        <RecordDrawer
          key={open.id}
          card={open}
          onClose={() => setOpenId(null)}
          onSaved={(next) => setRows(rows.map((item) => (item.id === next.id ? next : item)))}
          onMoved={onMoved}
          onRemove={(id) => {
            setRows((current) => current.filter((item) => item.id !== id));
            setOpenId(null);
          }}
          onStale={() => router.refresh()}
          bottomReserve={drawerBottomReserve(drawerPhone, Boolean(undoToast))}
        />
      ) : null}
      {undoToast ? (
        <div className={toastSpotClass(toastSpot(Boolean(open), drawerPhone))}>
          <div role="status" className="flex items-center gap-3 rounded-lg bg-accent px-4 py-2 text-sm text-on-accent shadow-paper">
            <span>{undoToast.message}</span>
            <button type="button" className="cursor-pointer font-semibold underline" onClick={() => void undoLastMove()}>
              Undo
            </button>
          </div>
        </div>
      ) : null}
      <PhoneNav active="performance" overdueCount={overdueCount} inboxCount={inboxCount} />
    </div>
  );
}

function accuracyLine(row: { hit: number; total: number; percent: number } | null): string {
  if (!row) return "No confident guesses yet.";
  return `${row.hit} of ${row.total} (${row.percent}%)`;
}

function TrackLink({ track, current, range, label }: { track: Track; current: Track; range: RangeKey; label: string }) {
  const active = track === current;
  return (
    <Link
      href={`/performance?track=${track}&range=${range}`}
      role="tab"
      aria-selected={active}
      className={`rounded-lg px-3 py-1.5 text-sm ${active ? "bg-accent text-on-accent" : "border border-line text-ink hover:border-accent"}`}
    >
      {label}
    </Link>
  );
}

function ChartCard({ title, takeaway, wide, children }: { title: string; takeaway: string; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`rounded-lg border border-line bg-card p-4 ${wide ? "lg:col-span-2" : ""}`}>
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <p className="mt-1 text-sm text-ink-muted">{takeaway}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}
