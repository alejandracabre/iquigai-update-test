"use server";

import { revalidatePath } from "next/cache";
import { quoteAiSpend, recordAiRun } from "@/lib/ai-spend";
import { costFromUsage } from "@/lib/ai-prices";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { cardView, companyJobPostUrls, updateCard } from "@/lib/company-store";
import { db } from "@/lib/db";
import { displayCompany } from "@/lib/card-links";
import { checkCompanyRoles, describePostings, fetchCareersPage } from "@/lib/roles-check";
import { titlesFromCareersPage } from "@/lib/roles-ai";
import { loadRolePostings, openRoleAlerts, rolePatch, saveRoleCheck } from "@/lib/roles-store";

export async function loadPmRoles(recordId: string) {
  return loadRolePostings(recordId);
}

export async function setRolePicked(postingId: string, picked: boolean) {
  assertLocalWriteAllowed();
  await db.jobDescription.update({ where: { id: postingId }, data: { picked } });
}

export async function loadNewRoles() {
  return openRoleAlerts();
}

export async function checkPmRoles(recordId: string, boardUrl?: string) {
  const record = await db.record.findUnique({ where: { id: recordId }, include: { org: true } }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("Record not found");
  const company = displayCompany({ company: record.company, name: record.name }).title;
  const pasted = boardUrl !== undefined ? boardUrl.trim() : (record.jobBoardUrl ?? "");
  const jobPostUrls = await companyJobPostUrls(record.companyId);
  if (!record.website?.trim() && !pasted && !jobPostUrls.length) {
    return { needsWebsite: true as const, needsReading: false as const, quote: null, patch: null, message: "Add a website first, or enrich the company." };
  }
  if (boardUrl !== undefined && pasted !== (record.jobBoardUrl ?? "")) {
    assertLocalWriteAllowed();
    await updateCard(record.id, { jobBoardUrl: pasted || null });
  }
  const check = await checkCompanyRoles({ website: record.website, company, boardUrl: pasted || null, jobPostUrls });
  if (check.status === "error") throw new Error(check.message ?? "The website did not load.");
  if (check.status === "needs-reading") {
    const quote = await quoteAiSpend("roles", 1);
    return { needsWebsite: false as const, needsReading: true as const, quote, patch: null, message: null };
  }
  const pendingScoreIds = await saveRoleCheck(record.id, company, check);
  return { needsWebsite: false as const, needsReading: false as const, quote: null, patch: rolePatch(check), message: check.message, pendingScoreIds };
}

export async function readPmRoles(recordId: string) {
  assertLocalWriteAllowed();
  const quote = await quoteAiSpend("roles", 1);
  if (quote.blocked) throw new Error(quote.blocked);
  const record = await db.record.findUnique({ where: { id: recordId }, include: { org: true } }).then((found) => (found ? cardView(found) : null));
  if (!record) throw new Error("Record not found");
  const company = displayCompany({ company: record.company, name: record.name }).title;
  const check = await checkCompanyRoles({ website: record.website, company, boardUrl: record.jobBoardUrl, jobPostUrls: await companyJobPostUrls(record.companyId) });
  if (check.status !== "needs-reading" || !check.careersUrl) throw new Error("This careers page can be read without AI.");
  const page = await fetchCareersPage(check.careersUrl);
  if (!page) throw new Error("The careers page did not load.");
  const read = await titlesFromCareersPage(page.text, page.url);
  const roles = await describePostings(read.roles);
  const next = {
    ...check,
    status: roles.length ? ("found" as const) : ("none" as const),
    board: roles.length ? "page" : null,
    roles,
    message: roles.length ? null : "No public job board found",
  };
  const pendingScoreIds = await saveRoleCheck(record.id, company, next);
  const cost = costFromUsage(read.usage);
  await recordAiRun({ kind: "roles", items: 1, costUsd: cost, note: company });
  revalidatePath("/settings");
  return { patch: rolePatch(next), cost, pendingScoreIds };
}

export async function createRoleCard(recordId: string, url: string) {
  assertLocalWriteAllowed();
  const [parent, posting] = await Promise.all([
    db.record.findUnique({ where: { id: recordId }, include: { org: true } }).then((found) => (found ? cardView(found) : null)),
    db.jobDescription.findFirst({ where: { recordId, url } }),
  ]);
  if (!parent || !posting) throw new Error("That role is not on this card.");
  const existing = await db.record.findFirst({ where: { jobPostUrl: url } });
  if (existing) return { id: existing.id, created: false };
  // A role at the same company joins the parent's company.
  const created = await db.record.create({
    data: {
      pipeline: "job",
      stage: "Lead",
      name: parent.company,
      companyId: parent.companyId,
      role: posting.title,
      jobPostUrl: posting.url,
    },
  });
  revalidatePath("/");
  return { id: created.id, created: true };
}

export async function dismissRoleAlert(id: string) {
  assertLocalWriteAllowed();
  await db.roleAlert.update({ where: { id }, data: { seenAt: new Date() } });
  revalidatePath("/today");
}
