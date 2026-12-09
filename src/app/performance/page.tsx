import { Suspense } from "react";
import { connection } from "next/server";
import { PerformanceView } from "@/components/PerformanceView";
import { parseAliases } from "@/lib/aliases";
import { parseFieldMeta } from "@/lib/enrich";
import type { BoardCard } from "@/lib/board";
import type { Pipeline } from "@/lib/constants";
import { cardView } from "@/lib/company-store";
import { db } from "@/lib/db";
import { loadDue } from "@/lib/due";
import { pendingSuggestionCount } from "@/lib/inbox";
import { leadQualityReport, parseLeadReasons } from "@/lib/lead-score";
import { loadPipelineSettings } from "@/lib/pipeline-settings";

export const maxDuration = 60;
import {
  fractionalFunnel,
  fractionalJourney,
  fractionalKpis,
  fractionalReplyDays,
  fractionalWeeks,
  ganttBars,
  jobFunnel,
  jobJourney,
  jobKpis,
  jobOutcomes,
  jobReplyDays,
  jobSources,
  jobTakeaway,
  jobWeeks,
  lostReasons,
  percentLabel,
  type MetricRecord,
  type RangeKey,
} from "@/lib/metrics";
import { isLogTouch } from "@/lib/lead-score-panel";

export default function Performance({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-ink-muted">Loading performance...</p>}>
      <PerformancePage searchParams={searchParams} />
    </Suspense>
  );
}

async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const params = await searchParams;
  const settings = await loadPipelineSettings();
  const track = params.track === "fractional" && settings.secondEnabled ? "fractional" : "job";
  const range: RangeKey = params.range === "90" || params.range === "30" ? params.range : "all";
  const now = new Date();
  const [records, due, inboxCount, feedback] = await Promise.all([
    db.record
      .findMany({
    include: {
      org: true,
      touches: { select: { date: true, channel: true, summary: true } },
      personLinks: { select: { outreachAt: true } },
      interviewRounds: { select: { date: true, number: true, type: true } },
      tasks: { where: { status: { not: "done" } }, select: { id: true } },
      _count: { select: { personLinks: true, interviewRounds: true } },
    },
      })
      .then((rows) => rows.map(cardView)),
    loadDue(now),
    pendingSuggestionCount(),
    db.leadFeedback.findMany({ select: { verdict: true, source: true, agentGuess: true, createdAt: true } }),
  ]);
  const quality = leadQualityReport(
    feedback.map((row) => ({ verdict: row.verdict, source: row.source, agentGuess: row.agentGuess, createdAt: row.createdAt.toISOString() })),
    now,
  );
  const metrics: MetricRecord[] = records.map((record) => ({
    id: record.id,
    pipeline: record.pipeline,
    stage: record.stage,
    step: record.step,
    furthestStep: record.furthestStep,
    closedReason: record.closedReason,
    origin: record.origin,
    name: record.name,
    company: record.company,
    aliases: parseAliases(record.aliases),
    firstContactDate: record.firstContactDate?.toISOString() ?? null,
    lastTouchDate: record.lastTouchDate?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    touches: record.touches
      .filter((touch) => !isLogTouch(touch.summary))
      .map((touch) => ({ date: touch.date.toISOString(), channel: touch.channel, summary: touch.summary })),
    rounds: record.interviewRounds.map((round) => ({ date: round.date?.toISOString() ?? null, number: round.number, type: round.type })),
    outreach: record.personLinks.map((link) => link.outreachAt?.toISOString()).filter((date): date is string => Boolean(date)),
    disqualifiedAt: record.disqualifiedAt?.toISOString() ?? null,
  }));
  const sharedBy = new Map<string, number>();
  for (const record of records) sharedBy.set(record.companyId, (sharedBy.get(record.companyId) ?? 0) + 1);
  const cards: BoardCard[] = records.map((record) => ({
    id: record.id,
    pipeline: record.pipeline as Pipeline,
    stage: record.stage,
    closedReason: record.closedReason,
    step: record.step,
    furthestStep: record.furthestStep,
    name: record.name,
    company: record.company,
    companyId: record.companyId,
    companyCardCount: sharedBy.get(record.companyId) ?? 1,
    role: record.role,
    remote: record.remote,
    comp: record.comp,
    nextStep: record.nextStep,
    nextStepDate: record.nextStepDate?.toISOString() ?? null,
    lastTouchDate: record.lastTouchDate?.toISOString() ?? null,
    firstContactDate: record.firstContactDate?.toISOString() ?? null,
    updatedAt: record.updatedAt.toISOString(),
    notes: record.notes,
    origin: record.origin,
    jobPostUrl: record.jobPostUrl,
    hiringManager: record.hiringManager,
    liveOpportunity: record.liveOpportunity,
    website: record.website,
    description: record.description,
    fundingRound: record.fundingRound,
    fundingAmount: record.fundingAmount,
    fundingDate: record.fundingDate?.toISOString() ?? null,
    employees: record.employees,
    pmCount: record.pmCount,
    matchRate: record.matchRate,
    matchReasons: parseLeadReasons(record.matchReasons),
    matchBadge: null,
    matchOverride: record.matchOverride,
    hasJobText: Boolean(record.jobText?.trim()),
    companyFit: record.companyFit,
    disqualifiedAt: record.disqualifiedAt?.toISOString() ?? null,
    leadScore: record.leadScore,
    leadVerdict: record.leadVerdict,
    leadReasons: parseLeadReasons(record.leadReasons),
    leadConfidence: record.leadConfidence,
    pitch: record.pitch,
    hq: record.hq,
    investors: record.investors,
    companyLinkedin: record.companyLinkedin,
    researchSource: record.researchSource,
    openRoles: record.openRoles,
    openRolesUrl: record.openRolesUrl,
    openPmRoles: record.openPmRoles,
    careersUrl: record.careersUrl,
    jobBoard: record.jobBoard,
    jobBoardGuessed: record.jobBoardGuessed,
    jobBoardUrl: record.jobBoardUrl,
    jobBoardPath: record.jobBoardPath,
    rolesCheckedAt: record.rolesCheckedAt?.toISOString() ?? null,
    remotePolicy: record.remotePolicy,
    fieldMeta: parseFieldMeta(record.fieldMeta),
    contactCount: record._count.personLinks,
    roundCount: record._count.interviewRounds,
    openTaskCount: record.tasks.length,
    aliases: parseAliases(record.aliases),
    createdAt: record.createdAt.toISOString(),
    ruleFlag: null,
  }));

  if (track === "fractional") {
    const kpis = fractionalKpis(metrics, range, now);
    const weeks = fractionalWeeks(metrics, range, now);
    const lost = lostReasons(metrics, range, now);
    const bars = ganttBars(metrics, "fractional", range, now);
    const topLost = [...lost].sort((a, b) => b.count - a.count)[0];
    return (
      <PerformanceView
        track="fractional"
        range={range}
        cards={cards}
        kpis={[
          { label: "Leads", value: String(kpis.leads) },
          { label: "Contacted", value: String(kpis.contacted) },
          { label: "Reply rate", value: percentLabel(kpis.replyRate) },
          { label: "Closed", value: String(kpis.closed) },
        ]}
        journey={fractionalJourney(metrics, range, now)}
        funnel={fractionalFunnel(metrics, range, now)}
        outcomes={null}
        weeks={weeks}
        sources={null}
        replyDays={fractionalReplyDays(metrics, range, now)}
        lost={lost}
        bars={bars}
        today={now.toISOString()}
        takeaways={{
          flow: `${kpis.inProgress} of ${kpis.contacted} contacted records reached a conversation`,
          funnel: `${kpis.closed} closed from ${kpis.contacted} contacted`,
          weeks: `${weeks.reduce((sum, row) => sum + row.count, 0)} companies contacted in the last 16 weeks`,
          reply: replyTakeaway(fractionalReplyDays(metrics, range, now)),
          lost: topLost && topLost.count ? `${topLost.label} is the most common lost reason` : "No lost records in this range",
          gantt: `${bars.filter((bar) => bar.open).length} still open`,
        }}
        overdueCount={due.overdueCount}
        inboxCount={inboxCount}
        quality={quality}
      />
    );
  }

  const kpis = jobKpis(metrics, range, now);
  const outcomes = jobOutcomes(metrics, range, now);
  const weeks = jobWeeks(metrics, range, now);
  const sources = jobSources(metrics, range, now);
  const replyDays = jobReplyDays(metrics, range, now);
  const bars = ganttBars(metrics, "job", range, now);
  const topOutcome = [...outcomes].sort((a, b) => b.count - a.count)[0];
  const bestSource = [...sources].sort((a, b) => b.interviewRate - a.interviewRate)[0];
  return (
    <PerformanceView
      track="job"
      range={range}
      cards={cards}
      kpis={[
        { label: "Applications", value: String(kpis.applications) },
        {
          label: "Response rate",
          value: percentLabel(kpis.responseRate),
          detail: `${kpis.replies} of ${kpis.applications}`,
          hint: "Companies that got a reply: an interview invite, a rejection, or another message from the company.",
        },
        { label: "Interview rate", value: percentLabel(kpis.interviewRate) },
        { label: "Offers", value: String(kpis.offers) },
      ]}
      journey={jobJourney(metrics, range, now)}
      funnel={jobFunnel(metrics, range, now)}
      outcomes={outcomes}
      weeks={weeks}
      sources={sources}
      replyDays={replyDays}
      lost={null}
      bars={bars}
      today={now.toISOString()}
      takeaways={{
        flow: jobTakeaway(metrics, range, now),
        funnel: `${kpis.interviews} of ${kpis.applications} applications reached an interview`,
        outcomes: topOutcome ? `${topOutcome.label}: ${topOutcome.count}` : "No closed outcomes in this range",
        weeks: `${weeks.reduce((sum, row) => sum + row.count, 0)} applications in the last 16 weeks`,
        sources: bestSource ? `${bestSource.label} has the highest interview rate at ${percentLabel(bestSource.interviewRate)}` : "No applications in this range",
        reply: replyTakeaway(replyDays),
        gantt: `${bars.filter((bar) => bar.open).length} still open`,
      }}
    overdueCount={due.overdueCount}
    inboxCount={inboxCount}
    quality={quality}
  />
  );
}

function replyTakeaway(rows: { label: string; count: number }[]): string {
  const top = [...rows].sort((a, b) => b.count - a.count)[0];
  if (!top || top.count === 0) return "No replies in this range";
  return `Most records land in ${top.label}`;
}
