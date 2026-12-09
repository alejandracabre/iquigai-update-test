export type McpChangeRow = {
  createdAt: string;
  connectionName: string;
  recordId: string | null;
};

export type McpChangeNotice = {
  changedAt: string | null;
  count: number;
  ids: string[];
  name: string | null;
};

export function mcpChangeNotice(rows: McpChangeRow[], since: string | null): McpChangeNotice {
  const ordered = [...rows].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  const latest = ordered[0]?.createdAt ?? null;
  if (!since) return { changedAt: latest, count: 0, ids: [], name: null };
  const fresh = ordered.filter((row) => row.createdAt > since && row.recordId);
  const ids = [...new Set(fresh.flatMap((row) => (row.recordId ? [row.recordId] : [])))];
  return {
    changedAt: fresh[0]?.createdAt ?? latest,
    count: ids.length,
    ids,
    name: fresh[0]?.connectionName?.trim() || null,
  };
}

export function mcpUpdateLabel(name: string | null, count: number): string {
  const who = name?.trim() || "Claude";
  const cards = count === 1 ? "card" : "cards";
  return `${who} updated ${count} ${cards}.`;
}
