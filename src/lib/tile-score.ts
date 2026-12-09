export type TileScore = {
  score: number;
  reasons: string[];
  missing: string[];
  cost: number | null;
};

export type TilePosting = {
  url: string;
  score: number | null;
  reasons: string[];
  missing: string[];
  cost: number | null;
};

export function tileMatchScore(input: {
  jobPostUrl: string | null;
  matchRate: number | null;
  matchReasons: string[];
  postings: TilePosting[];
}): TileScore | null {
  const job = normalizeUrl(input.jobPostUrl);
  const posting = input.postings.find((item) => item.score != null && job && normalizeUrl(item.url) === job);
  if (posting && posting.score != null) {
    return { score: posting.score, reasons: posting.reasons, missing: posting.missing, cost: posting.cost };
  }
  if (input.matchRate == null) return null;
  return { score: input.matchRate, reasons: input.matchReasons, missing: [], cost: null };
}

function normalizeUrl(value: string | null): string {
  return (value ?? "").trim().replace(/\/+$/, "");
}
