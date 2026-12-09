import { revalidatePath } from "next/cache";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { mergeFieldMeta, updateCard } from "@/lib/company-store";
import { db } from "@/lib/db";
import { parseFieldMeta } from "@/lib/enrich";
import type { PmPosting } from "@/lib/job-boards";
import { pathLabel } from "@/lib/job-boards";
import { chooseCardScore, passesCheapMatch, readStringList, scoreIsFresh, textKey } from "@/lib/match";
import { readScoringFilter } from "@/lib/scoring-filter";
import type { RolesCheck } from "@/lib/roles-check";

export async function saveRoleCheck(recordId: string, company: string, check: RolesCheck): Promise<string[]> {
  assertLocalWriteAllowed();
  const existing = await db.record.findUnique({
    where: { id: recordId },
    select: {
      companyId: true,
      fieldMeta: true,
      org: { select: { rolesCheckedAt: true, fieldMeta: true } },
      matchOverride: true,
      matchRate: true,
      jobPostUrl: true,
      jobDescriptions: true,
    },
  });
  if (!existing) throw new Error("Record not found");
  const found = check.status === "found";
  const count = found ? check.roles.length : null;
  const source = check.careersUrl;
  const previous = new Set(existing.jobDescriptions.map((job) => job.url));
  const baseline = existing.org.rolesCheckedAt != null;
  const cv = await db.masterCv.findUnique({ where: { id: 1 }, select: { updatedAt: true, text: true } });
  const filter = await readScoringFilter();
  const cvUpdatedAt = cv?.text.trim() ? cv.updatedAt : null;
  const pending: string[] = [];

  if (!found || check.roles.length === 0) {
    await db.jobDescription.deleteMany({ where: { recordId } });
  } else {
    const keep = new Set(check.roles.map((role) => role.url));
    await db.jobDescription.deleteMany({ where: { recordId, url: { notIn: [...keep] } } });
    for (const role of check.roles) {
      const text = role.description.replace(/\s+/g, " ").trim();
      const key = textKey(text);
      const prev = existing.jobDescriptions.find((job) => job.url === role.url);
      const fresh = scoreIsFresh({
        score: prev?.matchScore ?? null,
        matchCvAt: prev?.matchCvAt ?? null,
        matchTextKey: prev?.matchTextKey ?? null,
        cvUpdatedAt,
        textKey: key,
      });
      const saved = await db.jobDescription.upsert({
        where: { recordId_url: { recordId, url: role.url } },
        create: {
          recordId,
          company,
          title: role.title,
          location: role.location,
          remote: role.remote,
          url: role.url,
          source: check.board ?? "page",
          postedAt: role.postedAt ? new Date(role.postedAt) : null,
          rawText: role.description,
          guessed: check.guessed,
        },
        update: {
          company,
          title: role.title,
          location: role.location,
          remote: role.remote,
          source: check.board ?? "page",
          postedAt: role.postedAt ? new Date(role.postedAt) : null,
          rawText: role.description,
          guessed: check.guessed,
        },
      });
      if (!fresh && text.length >= 40 && passesCheapMatch({ title: role.title, remote: role.remote, location: role.location }, filter)) {
        pending.push(saved.id);
      }
    }
  }
  const postings = await db.jobDescription.findMany({ where: { recordId }, select: { url: true, matchScore: true } });
  const matchRate = chooseCardScore({
    override: existing.matchOverride,
    saved: existing.matchRate,
    jobPostUrl: existing.jobPostUrl,
    postings: postings.map((posting) => ({ url: posting.url, score: posting.matchScore })),
  });
  if (baseline && found) {
    const fresh = check.roles.filter((role) => !previous.has(role.url));
    if (fresh.length) {
      await db.roleAlert.createMany({
        data: fresh.map((role) => ({ companyId: existing.companyId, title: role.title, url: role.url })),
        skipDuplicates: true,
      });
    }
  }

  await updateCard(recordId, {
      careersUrl: check.careersUrl,
      jobBoard: found ? check.board : check.status === "none" ? null : check.board,
      jobBoardSlug: found ? check.slug : null,
      jobBoardGuessed: check.guessed,
      jobBoardPath: pathLabel(check.path) || null,
      openPmRoles: count,
      openRoles: found ? String(count) : null,
      openRolesUrl: source,
      rolesCheckedAt: new Date(),
      fieldMeta: stamp(mergeFieldMeta(existing.fieldMeta, existing.org.fieldMeta), source),
      matchRate,
  });
  try {
    revalidatePath("/");
    revalidatePath("/today");
  } catch {
    // Scripts have no page cache to refresh.
  }
  return pending;
}

export async function loadRolePostings(recordId: string) {
  const rows = await db.jobDescription.findMany({
    // A pasted description on a card with no job post link is not a role.
    where: { recordId, NOT: { url: { startsWith: "paste:" } } },
    orderBy: { title: "asc" },
    select: {
      id: true,
      title: true,
      location: true,
      remote: true,
      url: true,
      postedAt: true,
      matchScore: true,
      matchReasons: true,
      matchMissing: true,
      matchCostUsd: true,
      picked: true,
    },
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    location: row.location,
    remote: row.remote,
    url: row.url,
    postedAt: row.postedAt?.toISOString() ?? null,
    score: row.matchScore,
    reasons: readStringList(row.matchReasons),
    missing: readStringList(row.matchMissing),
    cost: row.matchCostUsd,
    picked: row.picked,
  }));
}

export async function openRoleAlerts() {
  const rows = await db.roleAlert.findMany({
    where: { seenAt: null },
    orderBy: { createdAt: "desc" },
    include: {
      company: {
        select: { name: true, records: { select: { id: true, stage: true }, orderBy: { updatedAt: "desc" }, take: 1 } },
      },
    },
  });
  return rows.flatMap((row) => {
    const card = row.company.records[0];
    if (!card) return [];
    return [{ id: row.id, recordId: card.id, company: row.company.name, stage: card.stage, title: row.title, url: row.url }];
  });
}

export function rolePatch(check: RolesCheck, checkedAt = new Date()): {
  openPmRoles: number | null;
  openRoles: string | null;
  openRolesUrl: string | null;
  careersUrl: string | null;
  jobBoard: string | null;
  jobBoardSlug: string | null;
  jobBoardGuessed: boolean;
  jobBoardPath: string | null;
  rolesCheckedAt: string;
} {
  const found = check.status === "found";
  return {
    openPmRoles: found ? check.roles.length : null,
    openRoles: found ? String(check.roles.length) : null,
    openRolesUrl: check.careersUrl,
    careersUrl: check.careersUrl,
    jobBoard: found ? check.board : null,
    jobBoardSlug: found ? check.slug : null,
    jobBoardGuessed: check.guessed,
    jobBoardPath: pathLabel(check.path) || null,
    rolesCheckedAt: checkedAt.toISOString(),
  };
}

export type { PmPosting };

function stamp(current: string, source: string | null): string {
  if (!source) return current;
  const meta = parseFieldMeta(current);
  const at = new Date().toISOString();
  meta.openRoles = { source, at };
  meta.openRolesUrl = { source, at };
  return JSON.stringify(meta);
}
