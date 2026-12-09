import { isInactiveRecord, type Pipeline } from "@/lib/constants";
import type { TileScore } from "@/lib/tile-score";
import type { FieldMeta } from "@/lib/enrich";
import { daysSince, isOnOrBeforeToday } from "@/lib/dates";
import { stepRank } from "@/lib/steps";

export type BoardPipeline = Pipeline | "all";

export type BoardCard = {
  id: string;
  pipeline: Pipeline;
  stage: string;
  closedReason: string | null;
  step: string | null;
  furthestStep: string | null;
  name: string;
  company: string | null;
  companyId: string;
  companyCardCount: number;
  role: string | null;
  remote: string | null;
  comp: string | null;
  nextStep: string | null;
  nextStepDate: string | null;
  lastTouchDate: string | null;
  firstContactDate: string | null;
  lastTouch?: { date: string; channel: string; summary: string } | null;
  updatedAt: string;
  notes: string | null;
  origin: string | null;
  jobPostUrl: string | null;
  hiringManager: string | null;
  liveOpportunity: boolean;
  website: string | null;
  description: string | null;
  fundingRound: string | null;
  fundingAmount: string | null;
  fundingDate: string | null;
  employees: string | null;
  pmCount: string | null;
  matchRate: number | null;
  matchReasons: string[];
  matchBadge: TileScore | null;
  matchOverride: boolean;
  // A job description is saved (pasted or fetched).
  hasJobText: boolean;
  companyFit: number | null;
  pitch: string | null;
  hq: string | null;
  investors: string | null;
  companyLinkedin: string | null;
  researchSource: string | null;
  openRoles: string | null;
  openRolesUrl: string | null;
  openPmRoles: number | null;
  careersUrl: string | null;
  jobBoard: string | null;
  jobBoardGuessed: boolean;
  jobBoardUrl: string | null;
  jobBoardPath: string | null;
  rolesCheckedAt: string | null;
  remotePolicy: string | null;
  fieldMeta: FieldMeta;
  contactCount: number;
  roundCount: number;
  openTaskCount: number;
  aliases: string[];
  createdAt: string;
  disqualifiedAt: string | null;
  ruleFlag: string | null;
  leadScore: number | null;
  leadVerdict: string | null;
  leadReasons: string[];
  leadConfidence: string | null;
};

export function stageDropId(stage: string): string {
  return `stage:${stage}`;
}

export function stageFromDropId(id: string): string | null {
  return id.startsWith("stage:") ? id.slice("stage:".length) : null;
}

export function isDue(
  card: Pick<BoardCard, "stage" | "step" | "nextStepDate" | "lastTouchDate" | "firstContactDate">,
  now = new Date(),
): boolean {
  if (isInactiveRecord(card.stage, card.step)) return false;
  if (card.nextStepDate && isOnOrBeforeToday(card.nextStepDate, now)) return true;
  const touch = card.lastTouchDate ?? card.firstContactDate;
  return touch != null && daysSince(touch, now) >= 14;
}

export function sortDiscarded(cards: BoardCard[]): BoardCard[] {
  return [...cards].sort((a, b) => {
    const rank = stepRank(b.furthestStep) - stepRank(a.furthestStep);
    if (rank) return rank;
    const left = a.lastTouchDate ?? "";
    const right = b.lastTouchDate ?? "";
    if (left !== right) return left < right ? 1 : -1;
    return 0;
  });
}

export type BoardSort = "activity" | "match" | "fit" | "name";
export type BoardScoreFilter = "all" | "70" | "50" | "roles";

export function passesScoreFilter(card: BoardCard, filter: BoardScoreFilter): boolean {
  if (filter === "all") return true;
  if (filter === "roles") return (card.openPmRoles ?? 0) > 0;
  if (card.matchRate == null) return false;
  if (filter === "70") return card.matchRate >= 70;
  return card.matchRate >= 50;
}

export function sortBoard(cards: BoardCard[], mode: BoardSort): BoardCard[] {
  const list = [...cards];
  if (mode === "match") return list.sort((a, b) => numberDesc(a.matchRate, b.matchRate) || byName(a, b));
  if (mode === "fit") return list.sort((a, b) => numberDesc(a.companyFit, b.companyFit) || byName(a, b));
  if (mode === "name") return list.sort(byName);
  return list.sort((a, b) => activityAt(b) - activityAt(a) || byName(a, b));
}

export function sortLeadColumn(cards: BoardCard[]): BoardCard[] {
  return [...cards].sort((a, b) => numberDesc(a.leadScore, b.leadScore) || byName(a, b));
}

function numberDesc(left: number | null, right: number | null): number {
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return right - left;
}

function activityAt(card: BoardCard): number {
  const iso = card.lastTouchDate ?? card.firstContactDate ?? card.updatedAt;
  const time = Date.parse(iso);
  return Number.isNaN(time) ? 0 : time;
}

function byName(a: BoardCard, b: BoardCard): number {
  return (a.company || a.name).localeCompare(b.company || b.name, undefined, { sensitivity: "base" });
}

export function sortCards(cards: BoardCard[]): BoardCard[] {
  return [...cards].sort((a, b) => {
    if (a.nextStepDate && b.nextStepDate && a.nextStepDate !== b.nextStepDate) {
      return a.nextStepDate < b.nextStepDate ? -1 : 1;
    }
    if (a.nextStepDate && !b.nextStepDate) return -1;
    if (!a.nextStepDate && b.nextStepDate) return 1;
    return a.updatedAt < b.updatedAt ? 1 : -1;
  });
}
