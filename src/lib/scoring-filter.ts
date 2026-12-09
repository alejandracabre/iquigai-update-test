import { db } from "@/lib/db";
import { DEFAULT_SCORE_PLACES, DEFAULT_SCORE_TITLES, scoringLines, type ScoringFilter } from "@/lib/match";

export async function readScoringFilter(): Promise<ScoringFilter> {
  const row = await db.syncState.findUnique({ where: { id: 1 }, select: { scoreTitles: true, scorePlaces: true } });
  return {
    titles: scoringLines(row?.scoreTitles, DEFAULT_SCORE_TITLES),
    places: scoringLines(row?.scorePlaces, DEFAULT_SCORE_PLACES),
  };
}

export function scoringText(lines: string[], fallback: string[]): string {
  return (lines.length ? lines : fallback).join("\n");
}
