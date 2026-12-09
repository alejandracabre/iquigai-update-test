import { Suspense } from "react";
import { connection } from "next/server";
import { Board } from "@/components/Board";
import { isPipeline, type Pipeline } from "@/lib/constants";
import type { BoardCard, BoardPipeline } from "@/lib/board";
import { cardView } from "@/lib/company-store";
import { db } from "@/lib/db";
import { loadDue } from "@/lib/due";
import { parseAliases } from "@/lib/aliases";
import { parseFieldMeta } from "@/lib/enrich";
import { readTemplates } from "@/lib/journey-store";
import { pairKey } from "@/lib/duplicates";
import { pendingSuggestionCount } from "@/lib/inbox";
import { parseLeadReasons } from "@/lib/lead-score";
import { ruleBreach } from "@/lib/lead-rules";
import { tileMatchScore } from "@/lib/tile-score";
import { loadLeadRules } from "@/lib/lead-rules-store";
import { loadPipelineSettings } from "@/lib/pipeline-settings";

export const maxDuration = 60;

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-ink-muted">Loading records...</p>}>
      <BoardPage searchParams={searchParams} />
    </Suspense>
  );
}

async function BoardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  await connection();
  const settings = await loadPipelineSettings();
  const requested = typeof params.pipeline === "string" ? params.pipeline : "job";
  let pipeline: BoardPipeline = requested === "all" || isPipeline(requested) ? requested : "job";
  if (!settings.secondEnabled && (pipeline === "fractional" || pipeline === "all")) pipeline = "job";
  const focusIds = typeof params.ids === "string" ? params.ids.split(",").filter(Boolean) : [];
  const startAdd = params.add === "1";
  const startDisqualified = params.disqualified === "1";
  const startSearch = params.search === "1";
  const startOpenId = typeof params.open === "string" ? params.open : null;
  const [records, due, inboxCount, templates, dismissals, leadRules] = await Promise.all([
    db.record
      .findMany({
    include: {
      org: true,
      _count: { select: { personLinks: true, interviewRounds: true } },
      tasks: { where: { status: { not: "done" } }, select: { id: true } },
      touches: { orderBy: { date: "desc" }, take: 1, select: { date: true, channel: true, summary: true } },
      jobDescriptions: {
        orderBy: { capturedAt: "desc" },
        take: 8,
        select: { url: true, matchScore: true, matchReasons: true, matchMissing: true, matchCostUsd: true },
      },
    },
    orderBy: { updatedAt: "desc" },
      })
      .then((rows) => rows.map(cardView)),
    loadDue(),
    pendingSuggestionCount(),
    readTemplates(),
    db.duplicateDismissal.findMany({ select: { leftId: true, rightId: true } }),
    loadLeadRules(),
  ]);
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
    lastTouch: record.touches[0]
      ? {
          date: record.touches[0].date.toISOString(),
          channel: record.touches[0].channel,
          summary: record.touches[0].summary,
        }
      : null,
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
    matchBadge: tileMatchScore({
      jobPostUrl: record.jobPostUrl,
      matchRate: record.matchRate,
      matchReasons: parseLeadReasons(record.matchReasons),
      postings: record.jobDescriptions.map((posting) => ({
        url: posting.url,
        score: posting.matchScore,
        reasons: parseLeadReasons(posting.matchReasons),
        missing: parseLeadReasons(posting.matchMissing),
        cost: posting.matchCostUsd,
      })),
    }),
    matchOverride: record.matchOverride,
    hasJobText: Boolean(record.jobText?.trim()),
    companyFit: record.companyFit,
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
    disqualifiedAt: record.disqualifiedAt?.toISOString() ?? null,
    leadScore: record.leadScore,
    leadVerdict: record.leadVerdict,
    leadReasons: parseLeadReasons(record.leadReasons),
    leadConfidence: record.leadConfidence,
    ruleFlag:
      record.stage === "Lead"
        ? ruleBreach(
            {
              pipeline: record.pipeline,
              role: record.role,
              company: record.company,
              description: record.description,
              remote: record.remote,
              hq: record.hq,
              remotePolicy: record.remotePolicy,
              posting: [record.jobText, record.description].filter((item): item is string => Boolean(item)).join("\n") || null,
              employees: record.employees,
              industry: null,
              comp: record.comp,
            },
            leadRules,
          )
        : null,
  }));

  return (
    <Board
      pipeline={pipeline}
      records={cards}
      focusIds={focusIds}
      startAdd={startAdd}
      startDisqualified={startDisqualified}
      startSearch={startSearch}
      startOpenId={startOpenId}
      overdueIds={due.overdueIds}
      overdueWhy={overdueNotes(due.items)}
      followUpDue={followUpDates(due.items)}
      templates={templates}
      dismissedPairs={dismissals.map((item) => pairKey(item.leftId, item.rightId))}
      overdueCount={due.overdueCount}
      inboxCount={inboxCount}
    />
  );
}

function followUpDates(items: { recordId: string; due: Date }[]): Record<string, string> {
  const dates: Record<string, string> = {};
  for (const item of items) {
    const iso = item.due.toISOString();
    if (!dates[item.recordId] || iso < dates[item.recordId]) dates[item.recordId] = iso;
  }
  return dates;
}

function overdueNotes(items: { recordId: string; why: string; bucket: string }[]): Record<string, string> {
  const notes: Record<string, string> = {};
  for (const item of items) {
    if (item.bucket !== "overdue") continue;
    notes[item.recordId] = notes[item.recordId] ? `${notes[item.recordId]}, ${item.why}` : item.why;
  }
  return notes;
}
