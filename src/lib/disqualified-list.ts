export type DisqualifiedInput = {
  id: string;
  pipeline: string;
  company: string | null;
  name: string;
  role: string | null;
  disqualifiedAt: string | null;
};

export type DisqualifiedFeedback = {
  recordId: string;
  verdict: string;
  reasons: string;
  source: string;
  createdAt: string;
};

export type DisqualifiedRow = {
  id: string;
  company: string;
  role: string;
  reasons: string[];
  date: string;
  source: string;
};

export function parseDisqualifyReasons(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean))];
  } catch {
    return [];
  }
}

export function disqualifiedRows(records: DisqualifiedInput[], feedback: DisqualifiedFeedback[], pipeline: string): DisqualifiedRow[] {
  const latest = new Map<string, DisqualifiedFeedback>();
  const ordered = feedback
    .filter((row) => row.verdict === "bad")
    .sort((left, right) => (left.createdAt < right.createdAt ? 1 : left.createdAt > right.createdAt ? -1 : 0));
  for (const row of ordered) {
    if (!latest.has(row.recordId)) latest.set(row.recordId, row);
  }
  return records
    .filter((record) => Boolean(record.disqualifiedAt) && (pipeline === "all" || record.pipeline === pipeline))
    .map((record) => {
      const note = latest.get(record.id);
      return {
        id: record.id,
        company: record.company?.trim() || record.name,
        role: record.role?.trim() || "",
        reasons: parseDisqualifyReasons(note?.reasons),
        date: record.disqualifiedAt ?? "",
        source: note?.source?.trim() || "unknown",
      };
    })
    .sort((left, right) => (left.date < right.date ? 1 : left.date > right.date ? -1 : left.company.localeCompare(right.company)));
}

export function filterDisqualified(rows: DisqualifiedRow[], reason: string): DisqualifiedRow[] {
  if (!reason || reason === "all") return rows;
  return rows.filter((row) => row.reasons.includes(reason));
}

export function disqualifiedReasonOptions(rows: DisqualifiedRow[]): string[] {
  const reasons = new Set<string>();
  for (const row of rows) {
    for (const reason of row.reasons) reasons.add(reason);
  }
  return [...reasons].sort((left, right) => left.localeCompare(right));
}

export function disqualifiedSourceLabel(source: string): string {
  if (source === "gmail") return "Gmail";
  if (source === "unknown") return "Unknown";
  return source.slice(0, 1).toUpperCase() + source.slice(1);
}
