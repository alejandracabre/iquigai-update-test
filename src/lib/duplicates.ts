import { websiteHost } from "@/lib/enrich";
import { stepRank } from "@/lib/steps";

const SUFFIXES = new Set(["inc", "incorporated", "ltd", "limited", "io", "software", "labs", "lab"]);
const SHARED_HOSTS = ["greenhouse.io", "lever.co", "ashbyhq.com", "breezy.hr", "workable.com", "smartrecruiters.com", "myworkdayjobs.com", "linkedin.com", "lnkd.in", "facebook.com", "twitter.com", "x.com", "github.com", "google.com"];

export const MERGE_FIELDS = [
  ["company", "Company"],
  ["role", "Role"],
  ["website", "Website"],
  ["companyLinkedin", "LinkedIn"],
  ["jobPostUrl", "Job post"],
  ["jobBoardUrl", "Job board URL"],
  ["openRolesUrl", "Open roles"],
  ["careersUrl", "Careers page"],
  ["description", "What they do"],
  ["comp", "Pay"],
  ["remote", "Remote"],
  ["hq", "HQ"],
  ["investors", "Investors"],
  ["fundingRound", "Funding round"],
  ["fundingAmount", "Funding amount"],
  ["employees", "Employees"],
  ["pitch", "Pitch"],
  ["hiringManager", "Hiring manager"],
  ["nextStep", "Next step"],
  ["matchRate", "Match rate"],
  ["companyFit", "Company fit"],
] as const;

export type MergeField = (typeof MERGE_FIELDS)[number][0];

export type DuplicateMember = {
  id: string;
  pipeline: string;
  stage: string;
  name: string;
  company: string | null;
  role: string | null;
  website: string | null;
  companyLinkedin: string | null;
  aliases: string[];
  furthestStep: string | null;
  updatedAt: string;
  roundCount: number;
};

export type DuplicateGroup = {
  id: string;
  members: DuplicateMember[];
  crossPipeline: boolean;
  reasons: string[];
};

export type FieldConflict = {
  field: MergeField;
  label: string;
  keep: string;
  drop: string;
  use: "keep" | "drop";
};

export function nameKey(value: string | null | undefined): string | null {
  if (!value) return null;
  const tokens = value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  while (tokens.length > 1 && SUFFIXES.has(tokens[tokens.length - 1] ?? "")) tokens.pop();
  if (tokens.length === 1 && SUFFIXES.has(tokens[0] ?? "")) return null;
  const key = tokens.join("");
  return key.length >= 3 ? key : null;
}

// Role text for duplicate checks: case, spacing and punctuation do not count.
// An empty role is its own value, so two cards with no role still match.
export function roleKey(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function siteKey(value: string | null | undefined): string | null {
  const host = websiteHost(value);
  if (!host) return null;
  const shared = SHARED_HOSTS.some((item) => host === item || host.endsWith(`.${item}`));
  if (!shared) return host;
  const text = value?.trim() ?? "";
  try {
    const url = new URL(text.includes("://") ? text : `https://${text}`);
    const slug = url.pathname.split("/").filter(Boolean)[0]?.toLowerCase() ?? "";
    return slug.length >= 2 ? `${host}/${slug}` : null;
  } catch {
    return null;
  }
}

export function linkedinKey(value: string | null | undefined): string | null {
  const host = websiteHost(value);
  if (!host || (!host.endsWith("linkedin.com") && host !== "lnkd.in")) return null;
  const text = value?.trim() ?? "";
  try {
    const url = new URL(text.includes("://") ? text : `https://${text}`);
    const path = url.pathname.replace(/\/+$/, "").toLowerCase();
    if (!path || path === "/company" || path === "/in") return null;
    return `${host}${path}`;
  } catch {
    return null;
  }
}

export function journeyScore(member: Pick<DuplicateMember, "stage" | "furthestStep" | "roundCount">): number {
  const furthest = stepRank(member.furthestStep) + 1;
  const stageIndex = ["Lead", "Applied", "Contacted", "In progress", "Offer"].indexOf(member.stage);
  const active = member.stage !== "Discarded" && member.stage !== "Lost" && member.stage !== "Closed";
  return furthest * 1000 + (active ? (stageIndex + 1) * 10 : 0) + Math.min(member.roundCount, 9);
}

export function closedLeadChoice(
  members: Array<{ id: string; stage: string; openPmRoles?: number | null }>,
): { closedId: string; leadId: string } | null {
  const furthest = members[0];
  if (!furthest || (furthest.stage !== "Discarded" && furthest.stage !== "Lost")) return null;
  const lead = members.find((member) => member.id !== furthest.id && member.stage === "Lead" && (member.openPmRoles ?? 0) > 0);
  return lead ? { closedId: furthest.id, leadId: lead.id } : null;
}

export function pairKey(left: string, right: string): string {
  return left < right ? `${left}:${right}` : `${right}:${left}`;
}

export function otherDuplicate(groups: DuplicateGroup[], id: string): DuplicateMember | null {
  const group = groups.find((item) => item.members.some((member) => member.id === id));
  return group?.members.find((member) => member.id !== id) ?? null;
}

export function duplicateGroups(records: DuplicateMember[], dismissed: Iterable<string> = []): DuplicateGroup[] {
  const hidden = new Set(dismissed);
  const parent = new Map(records.map((record) => [record.id, record.id]));
  const reasons = new Map<string, Set<string>>();
  function find(id: string): string {
    const next = parent.get(id) ?? id;
    if (next === id) return id;
    const root = find(next);
    parent.set(id, root);
    return root;
  }
  function unite(left: string, right: string, reason: string) {
    if (left === right || hidden.has(pairKey(left, right))) return;
    const a = find(left);
    const b = find(right);
    const root = a < b ? a : b;
    const other = a < b ? b : a;
    if (a !== b) parent.set(other, root);
    const bucket = reasons.get(root) ?? new Set<string>();
    bucket.add(reason);
    reasons.set(root, bucket);
    if (a !== b) {
      for (const item of reasons.get(other) ?? []) bucket.add(item);
      reasons.delete(other);
    }
  }

  // Cards that share a company are not duplicates by themselves. A pair is a
  // possible duplicate only when the company matches AND the pipeline matches
  // AND the role matches (or both cards have no role).
  const buckets = new Map<string, { id: string; reason: string }[]>();
  for (const record of records) {
    const scope = `${record.pipeline}|${roleKey(record.role)}|`;
    for (const item of identityKeys(record)) {
      const key = scope + item.key;
      const list = buckets.get(key) ?? [];
      list.push({ id: record.id, reason: item.reason });
      buckets.set(key, list);
    }
  }
  for (const list of buckets.values()) {
    for (let index = 0; index < list.length; index += 1) {
      for (let next = index + 1; next < list.length; next += 1) {
        const left = list[index];
        const right = list[next];
        if (!left || !right) continue;
        unite(left.id, right.id, left.reason);
      }
    }
  }

  const grouped = new Map<string, DuplicateMember[]>();
  for (const record of records) {
    const root = find(record.id);
    const list = grouped.get(root) ?? [];
    list.push(record);
    grouped.set(root, list);
  }
  return [...grouped.entries()]
    .filter(([, members]) => members.length > 1)
    .map(([root, members]) => {
      const ordered = [...members].sort((a, b) => {
        const score = journeyScore(b) - journeyScore(a);
        if (score) return score;
        return a.updatedAt < b.updatedAt ? 1 : -1;
      });
      const pipelines = new Set(ordered.map((member) => member.pipeline));
      return {
        id: ordered.map((member) => member.id).sort().join(":"),
        members: ordered,
        crossPipeline: pipelines.size > 1,
        reasons: [...(reasons.get(root) ?? [])].sort(),
      };
    })
    .sort((a, b) => (a.members[0]?.company || a.members[0]?.name || "").localeCompare(b.members[0]?.company || b.members[0]?.name || ""));
}

export function fieldConflicts(
  keep: Record<string, unknown>,
  drop: Record<string, unknown>,
  keepUpdated: string,
  dropUpdated: string,
): FieldConflict[] {
  const preferDrop = dropUpdated > keepUpdated;
  const conflicts: FieldConflict[] = [];
  for (const [field, label] of MERGE_FIELDS) {
    const left = textValue(keep[field]);
    const right = textValue(drop[field]);
    if (!left || !right || left === right) continue;
    conflicts.push({ field, label, keep: left, drop: right, use: preferDrop ? "drop" : "keep" });
  }
  return conflicts;
}

function identityKeys(record: DuplicateMember): { key: string; reason: string }[] {
  const items: { key: string; reason: string }[] = [];
  const seen = new Set<string>();
  function add(key: string | null, reason: string) {
    if (!key || seen.has(key)) return;
    seen.add(key);
    items.push({ key, reason });
  }
  add(siteKey(record.website) ? `site:${siteKey(record.website)}` : null, "Same website");
  add(nameKey(record.company) ? `name:${nameKey(record.company)}` : null, "Same name");
  add(nameKey(record.name) ? `name:${nameKey(record.name)}` : null, "Same name");
  for (const alias of record.aliases) {
    add(siteKey(alias) ? `site:${siteKey(alias)}` : null, "Same website");
    add(nameKey(alias) ? `name:${nameKey(alias)}` : null, "Same alias");
  }
  add(linkedinKey(record.companyLinkedin) ? `li:${linkedinKey(record.companyLinkedin)}` : null, "Same LinkedIn");
  return items;
}

function textValue(value: unknown): string {
  if (typeof value === "number") return String(value);
  return typeof value === "string" ? value.trim() : "";
}
