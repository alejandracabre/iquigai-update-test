"use server";

import { revalidatePath } from "next/cache";
import { quoteAiSpend, recordAiRun } from "@/lib/ai-spend";
import { addUsageInto, costFromUsage, emptyUsage } from "@/lib/ai-prices";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { cardView } from "@/lib/company-store";
import { db } from "@/lib/db";
import { displayCompany } from "@/lib/card-links";
import { chooseCardScore, jobDescriptionText, matchIsStale, passesCheapMatch, readStringList, scoreIsFresh, textKey, type ScoringFilter } from "@/lib/match";
import { readScoringFilter } from "@/lib/scoring-filter";
import { scoreRole } from "@/lib/match-ai";
import { fetchJobPost, httpFetcher } from "@/lib/job-post-fetch";

export async function loadMatch(recordId: string) {
  const [record, cv, postings] = await Promise.all([
    db.record.findUnique({ where: { id: recordId }, include: { org: true } }).then((found) => (found ? cardView(found) : null)),
    db.masterCv.findUnique({ where: { id: 1 } }),
    db.jobDescription.findMany({
      where: { recordId },
      select: { url: true, rawText: true, matchScore: true, matchReasons: true, matchMissing: true, matchCostUsd: true },
    }),
  ]);
  if (!record) throw new Error("Record not found");
  const jd = jobDescriptionText({ jobText: record.jobText, jobPostUrl: record.jobPostUrl, postings });
  const cvUpdatedAt = cv?.text.trim() ? cv.updatedAt.toISOString() : null;
  const chosen = chosenPosting(record.jobPostUrl, record.matchOverride, postings);
  return {
    hasCv: Boolean(cvUpdatedAt),
    jobText: record.jobText ?? "",
    hasJd: Boolean(jd),
    score: record.matchRate,
    companyFit: record.companyFit,
    reasons: chosen ? readStringList(chosen.matchReasons) : readStringList(record.matchReasons),
    missing: chosen ? readStringList(chosen.matchMissing) : readStringList(record.matchMissing),
    cost: chosen?.matchCostUsd ?? null,
    override: record.matchOverride,
    matchedAt: record.matchedAt?.toISOString() ?? null,
    // A number typed by hand is never out of date. A match saved by an AI
    // tool (set_match_score) is, when the CV or the description changes.
    stale: matchIsStale({
      scored: record.matchRate != null && (!record.matchOverride || record.matchedAt != null),
      matchCvAt: record.matchCvAt?.toISOString() ?? null,
      matchJdKey: record.matchJdKey,
      cvUpdatedAt,
      jdKey: jd?.key ?? null,
    }),
  };
}

function chosenPosting(
  jobPostUrl: string | null,
  override: boolean,
  postings: { url: string; matchScore: number | null; matchReasons: string; matchMissing: string; matchCostUsd: number | null }[],
) {
  if (override) return null;
  const tracked = jobPostUrl?.trim();
  if (tracked) return postings.find((posting) => posting.url === tracked) ?? null;
  return postings
    .filter((posting) => posting.matchScore != null)
    .sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0))[0] ?? null;
}

export async function saveMasterCv(text: string) {
  assertLocalWriteAllowed();
  const clean = text.replace(/\u0000/g, "").trim();
  if (clean.length < 40) throw new Error("Paste more of your Master CV. A few lines is not enough to score against.");
  await db.masterCv.upsert({ where: { id: 1 }, create: { id: 1, text: clean }, update: { text: clean } });
  revalidatePath("/settings");
}

export async function readMasterCv() {
  const cv = await db.masterCv.findUnique({ where: { id: 1 } });
  return { text: cv?.text ?? "", updatedAt: cv?.updatedAt.toISOString() ?? null };
}

export async function saveJobText(recordId: string, text: string) {
  assertLocalWriteAllowed();
  const clean = text.trim();
  const record = await db.record.findUnique({
    where: { id: recordId },
    select: { jobPostUrl: true, jobDescriptions: { select: { id: true, url: true, matchTextKey: true } } },
  });
  await db.record.update({ where: { id: recordId }, data: { jobText: clean || null } });
  const url = record?.jobPostUrl?.trim() || pastedUrl(recordId);
  const posting = record?.jobDescriptions.find((item) => item.url === url) ?? null;
  if (posting && textKey(clean) !== posting.matchTextKey) {
    await db.jobDescription.update({
      where: { id: posting.id },
      data: { rawText: clean, matchScore: null, matchReasons: "[]", matchMissing: "[]", matchCvAt: null, matchTextKey: null, matchCostUsd: null },
    });
    await refreshCardScore(recordId);
  }
  revalidatePath("/");
}

// "Get job description": read the job post link and save the text. When the
// link was edited and not saved yet, the new link is saved too.
export async function getJobDescription(recordId: string, url: string): Promise<{ ok: true; words: number; source: string } | { ok: false; reason: string }> {
  assertLocalWriteAllowed();
  const link = url.trim();
  if (!link) return { ok: false, reason: "Add the job post link first." };
  const result = await fetchJobPost(link, httpFetcher);
  if (!result.ok) return result;
  const record = await db.record.findUnique({ where: { id: recordId }, select: { jobPostUrl: true } });
  if (!record) throw new Error("Record not found");
  if (record.jobPostUrl?.trim() !== link) await db.record.update({ where: { id: recordId }, data: { jobPostUrl: link } });
  await saveJobText(recordId, result.text);
  return { ok: true, words: result.text.split(/\s+/).filter(Boolean).length, source: result.source };
}

export async function saveMatchOverride(recordId: string, score: number | null) {
  assertLocalWriteAllowed();
  if (score != null && (!Number.isInteger(score) || score < 0 || score > 100)) throw new Error("Match rate is a whole number from 0 to 100.");
  await db.record.update({
    where: { id: recordId },
    data: { matchOverride: score != null, ...(score != null ? { matchRate: score, matchedAt: null } : {}) },
  });
  const matchRate = score != null ? score : await refreshCardScore(recordId);
  revalidatePath("/");
  return { matchRate, matchOverride: score != null };
}

export async function quoteMatch(count: number) {
  return quoteAiSpend("lead-score", count);
}

export async function saveScoringFilter(titles: string, places: string) {
  assertLocalWriteAllowed();
  const scoreTitles = titles.replace(/\r/g, "").trim();
  const scorePlaces = places.replace(/\r/g, "").trim();
  if (scoreTitles.length > 2000 || scorePlaces.length > 2000) throw new Error("Keep each list under 2000 characters.");
  await db.syncState.upsert({
    where: { id: 1 },
    create: { id: 1, scoreTitles, scorePlaces },
    update: { scoreTitles, scorePlaces },
  });
  revalidatePath("/settings");
}

export async function pendingMatches(ids: string[], force = false) {
  const unique = [...new Set(ids)].slice(0, 20);
  const cv = await db.masterCv.findUnique({ where: { id: 1 } });
  const cvUpdatedAt = cv?.text.trim() ? cv.updatedAt : null;
  const rows: { recordId: string; postingId: string; company: string }[] = [];
  const filter = await readScoringFilter();
  for (const id of unique) {
    const record = await db.record.findUnique({
      where: { id },
      select: { name: true, role: true, jobPostUrl: true, jobText: true, jobDescriptions: true , org: true },
    }).then((found) => (found ? cardView(found) : null));
    if (!record || !cvUpdatedAt) continue;
    const company = displayCompany({ company: record.company, name: record.name }).title;
    const tracked = record.jobPostUrl?.trim();
    const eligible = eligiblePostings(record, cvUpdatedAt, force, filter).filter((posting) => !force || !tracked || posting.url === tracked);
    for (const posting of eligible) {
      rows.push({ recordId: id, postingId: posting.id, company });
    }
    const pasted = record.jobText?.replace(/\s+/g, " ").trim() ?? "";
    // A pasted description is matched too when the card has no job post link.
    const pasteKey = tracked || pastedUrl(id);
    if (pasted.length >= 40 && !record.jobDescriptions.some((posting) => posting.url === pasteKey)) {
      if (passesCheapMatch({ title: record.role ?? "", remote: null, location: record.remotePolicy }, filter)) {
        rows.push({ recordId: id, postingId: `paste:${id}`, company });
      }
    }
  }
  return rows;
}

export async function scorePosting(recordId: string, postingId: string, force = false) {
  assertLocalWriteAllowed();
  const quote = await quoteAiSpend("lead-score", 1);
  if (quote.blocked) throw new Error(quote.blocked);
  const cv = await db.masterCv.findUnique({ where: { id: 1 } });
  if (!cv?.text.trim()) throw new Error("Add your Master CV in Settings first.");
  const record = await db.record.findUnique({ where: { id: recordId }, include: { org: true } }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("Record not found");
  const posting = await ensurePosting(record, postingId);
  if (!posting) throw new Error("That role is not on this card.");
  const company = displayCompany({ company: record.company, name: record.name }).title;
  const text = posting.rawText.replace(/\s+/g, " ").trim();
  const key = textKey(text);
  const fresh = scoreIsFresh({
    score: posting.matchScore,
    matchCvAt: posting.matchCvAt,
    matchTextKey: posting.matchTextKey,
    cvUpdatedAt: cv.updatedAt,
    textKey: key,
  });
  if (fresh && !force) {
    const matchRate = await refreshCardScore(recordId);
    return { id: recordId, postingId: posting.id, company, score: posting.matchScore, cost: posting.matchCostUsd ?? 0, matchRate, error: null as string | null };
  }
  const filter = await readScoringFilter();
  if (text.length < 40 || !passesCheapMatch({ title: posting.title, remote: posting.remote, location: posting.location }, filter)) {
    return { id: recordId, postingId: posting.id, company, score: null, cost: 0, matchRate: record.matchRate, error: null as string | null };
  }
  const usage = emptyUsage();
  try {
    const scored = await scoreRole({ cv: cv.text, job: text, company, role: posting.title });
    addUsageInto(usage, scored.usage);
    const cost = costFromUsage(usage);
    await db.jobDescription.update({
      where: { id: posting.id },
      data: {
        matchScore: scored.score.score,
        matchReasons: JSON.stringify(scored.score.reasons),
        matchMissing: JSON.stringify(scored.score.missing),
        matchCvAt: cv.updatedAt,
        matchTextKey: key,
        matchCostUsd: cost,
      },
    });
    const matchRate = await refreshCardScore(recordId);
    await db.record.update({ where: { id: recordId }, data: { matchedAt: new Date() } });
    await recordAiRun({ kind: "lead-score", items: 1, costUsd: cost, note: company });
    revalidatePath("/");
    return { id: recordId, postingId: posting.id, company, score: scored.score.score, cost, matchRate, error: null as string | null };
  } catch (error) {
    return {
      id: recordId,
      postingId: posting.id,
      company,
      score: null,
      cost: 0,
      matchRate: record.matchRate,
      error: error instanceof Error ? error.message : "Couldn't score that role.",
    };
  }
}

async function refreshCardScore(recordId: string) {
  const record = await db.record.findUnique({
    where: { id: recordId },
    select: {
      matchOverride: true,
      matchRate: true,
      jobPostUrl: true,
      jobDescriptions: { select: { url: true, matchScore: true, matchCvAt: true, matchTextKey: true } },
    },
  });
  if (!record) return null;
  const postings = record.jobDescriptions.map((posting) => ({ url: posting.url, score: posting.matchScore }));
  const matchRate = chooseCardScore({
    override: record.matchOverride,
    saved: record.matchRate,
    jobPostUrl: record.jobPostUrl,
    postings,
  });
  const tracked = record.jobPostUrl?.trim();
  const chosen = tracked
    ? record.jobDescriptions.find((posting) => posting.url === tracked)
    : record.jobDescriptions.filter((posting) => posting.matchScore != null).sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0))[0];
  await db.record.update({
    where: { id: recordId },
    data: {
      matchRate,
      ...(record.matchOverride || !chosen?.matchCvAt
        ? {}
        : { matchCvAt: chosen.matchCvAt, matchJdKey: chosen.matchTextKey }),
    },
  });
  return matchRate;
}

function eligiblePostings(
  record: {
    role: string | null;
    jobPostUrl: string | null;
    jobText: string | null;
    jobDescriptions: {
      id: string;
      title: string;
      url: string;
      location: string | null;
      remote: string | null;
      rawText: string;
      matchScore: number | null;
      matchCvAt: Date | null;
      matchTextKey: string | null;
    }[];
  },
  cvUpdatedAt: Date,
  force: boolean,
  filter: ScoringFilter,
) {
  return record.jobDescriptions.filter((posting) => {
    const text = posting.rawText.replace(/\s+/g, " ").trim();
    if (text.length < 40) return false;
    if (!passesCheapMatch({ title: posting.title || record.role || "", remote: posting.remote, location: posting.location }, filter)) return false;
    if (force) return true;
    return !scoreIsFresh({
      score: posting.matchScore,
      matchCvAt: posting.matchCvAt,
      matchTextKey: posting.matchTextKey,
      cvUpdatedAt,
      textKey: textKey(text),
    });
  });
}

// The key for a pasted description on a card with no job post link.
function pastedUrl(recordId: string): string {
  return `paste:${recordId}`;
}

async function ensurePosting(
  record: {
    id: string;
    company: string | null;
    name: string;
    role: string | null;
    jobPostUrl: string | null;
    jobText: string | null;
    remotePolicy: string | null;
  },
  postingId: string,
) {
  const existing = await db.jobDescription.findFirst({ where: { id: postingId, recordId: record.id } });
  if (existing) return existing;
  const pasted = record.jobText?.replace(/\s+/g, " ").trim() ?? "";
  const url = record.jobPostUrl?.trim() || pastedUrl(record.id);
  if (pasted.length < 40 || postingId !== `paste:${record.id}`) return null;
  return db.jobDescription.upsert({
    where: { recordId_url: { recordId: record.id, url } },
    create: {
      recordId: record.id,
      company: record.company || record.name,
      title: record.role || "Role",
      location: record.remotePolicy,
      remote: /remote|hybrid/i.test(record.remotePolicy ?? "") ? "yes" : null,
      url,
      source: "paste",
      rawText: pasted,
    },
    update: { rawText: pasted, title: record.role || "Role", location: record.remotePolicy },
  });
}
