"use server";

import { readdirSync } from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import * as XLSX from "xlsx";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { cardView, createCard, updateCard } from "@/lib/company-store";
import { db } from "@/lib/db";
import { torontoNoon } from "@/lib/dates";
import { parseAliases } from "@/lib/aliases";
import { describePostings } from "@/lib/roles-check";
import { previewCounts, previewLeads, type JobmcpRow, type LeadPreview } from "@/lib/jobmcp-import";

export async function listLeadFiles(): Promise<string[]> {
  if (process.env.VERCEL) return [];
  const directory = path.join(process.cwd(), "imports");
  try {
    return readdirSync(directory).filter((name) => name.endsWith(".csv")).sort();
  } catch {
    return [];
  }
}

export async function previewLeadFile(name: string) {
  const file = safeCsv(name);
  const { readFileSync } = await import("node:fs");
  return previewLeadCsv(readFileSync(file, "utf8"));
}

export async function previewLeadCsv(csv: string) {
  const rows = previewLeads(parseLeadCsv(csv), await existingLeads());
  return { rows, counts: previewCounts(rows) };
}

export async function commitLeadImport(rows: LeadPreview[]) {
  assertLocalWriteAllowed();
  const chosen = rows.filter((row) => row.picked && row.status !== "skip" && row.status !== "duplicate" && row.url);
  const groups = new Map<string, LeadPreview[]>();
  for (const row of chosen) {
    const key = row.recordId ?? `new:${row.groupKey}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  let created = 0;
  let added = 0;
  const recordIds: string[] = [];
  const postingIds: string[] = [];
  for (const [key, roles] of groups) {
    const first = roles[0];
    if (!first) continue;
    if (key.startsWith("new:")) {
      const record = await createCard({
          pipeline: "job",
          stage: "Lead",
          name: first.company,
          company: first.company,
          website: first.website || null,
          remote: roles.every((role) => role.remote === "yes") ? "yes" : null,
          comp: onlySalary(roles),
          description: unique(roles.map((role) => role.whyFit)).join(". ") || null,
          notes: noteText(roles),
          researchSource: "jobmcp",
          nextStep: "Research company",
          jobPostUrl: roles.find((role) => role.picked)?.url ?? null,
          openPmRoles: roles.length,
          openRoles: String(roles.length),
          openRolesUrl: first.website || roles[0]?.url || null,
      });
      created += 1;
      recordIds.push(record.id);
      postingIds.push(...(await writeRoles(record.id, first.company, roles)));
      continue;
    }
    const existing = await db.record.findUnique({ where: { id: key }, select: { id: true, companyId: true, stage: true, jobPostUrl: true, notes: true, name: true, org: true } }).then((found) => (found ? cardView(found) : null));
    if (!existing) continue;
    postingIds.push(...(await writeRoles(existing.id, existing.company || existing.name, roles)));
    const count = await db.jobDescription.count({ where: { recordId: existing.id } });
    await updateCard(existing.id, {
      openPmRoles: count,
      openRoles: String(count),
      jobPostUrl: existing.jobPostUrl || roles.find((role) => role.picked)?.url || null,
      notes: appendNotes(existing.notes, noteText(roles)),
    });
    added += roles.length;
    recordIds.push(existing.id);
    if (existing.stage === "Discarded" || existing.stage === "Lost") {
      await db.roleAlert.createMany({
        data: roles.map((role) => ({ companyId: existing.companyId, title: role.title, url: role.url })),
        skipDuplicates: true,
      });
    }
  }
  revalidatePath("/");
  revalidatePath("/today");
  return {
    summary: `${created} ${created === 1 ? "card" : "cards"} created, ${added} ${added === 1 ? "role" : "roles"} added to existing cards, ${rows.filter((row) => row.status === "duplicate").length} ${rows.filter((row) => row.status === "duplicate").length === 1 ? "duplicate" : "duplicates"} skipped`,
    created,
    added,
    recordIds,
    postingIds,
  };
}

export async function fillLeadDescriptions(postingIds: string[]) {
  assertLocalWriteAllowed();
  const rows = await db.jobDescription.findMany({
    where: { id: { in: postingIds }, OR: [{ rawText: "" }, { rawText: { startsWith: "Pay:" } }] },
    select: { id: true, title: true, location: true, remote: true, url: true },
  });
  const described = await describePostings(
    rows.map((row) => ({
      title: row.title,
      location: row.location,
      remote: row.remote === "yes" || row.remote === "no" ? row.remote : null,
      postedAt: null,
      url: row.url,
      description: "",
    })),
  );
  let filled = 0;
  for (const row of rows) {
    const text = described.find((item) => item.url === row.url)?.description.replace(/\s+/g, " ").trim() ?? "";
    if (text.length < 40) continue;
    await db.jobDescription.update({ where: { id: row.id }, data: { rawText: text } });
    filled += 1;
  }
  return { filled };
}

async function existingLeads() {
  const records = await db.record.findMany({
    select: {
      id: true,
      name: true,
      stage: true,
      closedReason: true,
      jobDescriptions: { select: { url: true } },
      org: true,
    },
  }).then((rows) => rows.map(cardView));
  return records.map((record) => ({
    id: record.id,
    company: record.company,
    name: record.name,
    website: record.website,
    stage: record.stage,
    closedReason: record.closedReason,
    aliases: parseAliases(record.aliases),
    urls: record.jobDescriptions.map((posting) => posting.url),
  }));
}

async function writeRoles(recordId: string, company: string, roles: LeadPreview[]): Promise<string[]> {
  const ids: string[] = [];
  for (const role of roles) {
    const saved = await db.jobDescription.upsert({
      where: { recordId_url: { recordId, url: role.url } },
      create: {
        recordId,
        company,
        title: role.title,
        location: role.location,
        remote: role.remote,
        url: role.url,
        source: "jobmcp",
        postedAt: role.postedDate ? torontoNoon(role.postedDate) : null,
        rawText: role.salary ? `Pay: ${role.salary}` : "",
        picked: role.picked,
      },
      update: {
        title: role.title,
        location: role.location,
        remote: role.remote,
        postedAt: role.postedDate ? torontoNoon(role.postedDate) : null,
        picked: role.picked,
      },
    });
    ids.push(saved.id);
  }
  return ids;
}

function parseLeadCsv(csv: string): JobmcpRow[] {
  const book = XLSX.read(csv, { type: "string" });
  const sheet = book.Sheets[book.SheetNames[0] ?? ""];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
  return rows.map((row) => ({
    company: text(row.company),
    website: text(row.website),
    roleTitle: text(row.role_title),
    location: text(row.location),
    remote: text(row.remote),
    jobPostUrl: text(row.job_post_url),
    postedDate: text(row.posted_date).slice(0, 10),
    salary: text(row.salary),
    whyFit: text(row.why_fit),
    recommendation: text(row.recommendation),
    note: text(row.note),
  }));
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function unique(values: (string | null)[]): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function onlySalary(roles: LeadPreview[]): string | null {
  const salaries = unique(roles.map((role) => role.salary));
  return salaries.length === 1 ? salaries[0]! : null;
}

function noteText(roles: LeadPreview[]): string | null {
  const lines = roles.flatMap((role) => [role.whyFit, role.note].filter((line): line is string => Boolean(line)).map((line) => `${role.title}: ${line}`));
  return lines.length ? lines.join("\n") : null;
}

function appendNotes(current: string | null, extra: string | null): string | null {
  if (!extra) return current;
  if (!current?.trim()) return extra;
  if (current.includes(extra)) return current;
  return `${current}\n${extra}`;
}

function safeCsv(name: string): string {
  const base = path.basename(name);
  if (base !== name || !base.endsWith(".csv")) throw new Error("Choose a CSV from imports.");
  return path.join(process.cwd(), "imports", base);
}
