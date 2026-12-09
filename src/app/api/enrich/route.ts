import { connection, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { formatInTimeZone } from "date-fns-tz";
import { addUsageInto, costFromUsage, emptyUsage, quoteFromSpend } from "@/lib/ai-prices";
import { monthSpend, recordAiRun } from "@/lib/ai-spend";
import { TIMEZONE } from "@/lib/constants";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { cardView, companyJobPostUrls, updateCard } from "@/lib/company-store";
import { db } from "@/lib/db";
import { researchCompany } from "@/lib/enrich-ai";
import { checkCompanyRoles } from "@/lib/roles-check";
import { saveRoleCheck } from "@/lib/roles-store";
import { cardNeedsEnrich, planSuggestions, valuesFromCard, type EnrichCompanyResult, type WebsiteOwner } from "@/lib/enrich";
import { redactSecret } from "@/lib/redact";
import { plainEnrichError } from "@/lib/sync-error";
import { sameOriginPost } from "@/lib/google-flow";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  await connection();
  if (!sameOriginPost(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const jar = await cookies();
  const signedIn = await verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
  if (!signedIn) return Response.json({ error: "Sign in first" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { accepted?: unknown; ids?: unknown; runId?: unknown; step?: unknown } | null;
  if (!body || body.accepted !== true) return Response.json({ error: "Accept the cost first." }, { status: 400 });
  const step = body.step === "roles" ? "roles" : "research";
  const ids = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 1) : [];
  if (!ids.length) return Response.json({ error: "Pick a company first." }, { status: 400 });

  try {
    assertLocalWriteAllowed();
    const records = await db.record.findMany({ where: { id: { in: ids } }, include: { org: true } }).then((rows) => rows.map(cardView));
    const owners = await websiteOwners();
    const ordered = ids.map((id) => records.find((record) => record.id === id)).filter((record) => record != null);
    const runnable = ordered.filter((record) => companyName(record) && cardNeedsEnrich(snapshot(record)));
    const existing = typeof body.runId === "string" ? await db.aiRun.findUnique({ where: { id: body.runId } }) : null;
    const prior = existing?.kind === "enrich" ? existing : null;
    const spend = await monthSpend();
    const quote = quoteFromSpend("enrich", step === "roles" ? 0 : runnable.length, spend.spent, spend.limit);
    if (step === "research" && quote.blocked) {
      return Response.json({
        blocked: quote.blocked,
        results: [],
        cost: prior?.costUsd ?? 0,
        items: prior?.items ?? 0,
        runId: prior?.id ?? null,
        fatal: null,
      });
    }

    const usage = emptyUsage();
    const results: EnrichCompanyResult[] = [];
    let researched = 0;
    let roles = 0;
    let fatal: string | null = null;
    for (const record of ordered) {
      const company = companyName(record);
      if (!company) {
        results.push({ id: record.id, company: record.name, rows: [], error: "Add a company name first." });
        continue;
      }
      try {
        if (step === "roles") {
          const website = record.website;
          const jobPostUrls = await companyJobPostUrls(record.companyId);
          if (!website && !jobPostUrls.length) {
            results.push({ id: record.id, company, rows: [], error: null });
            continue;
          }
          const check = await checkCompanyRoles({ website, company, boardUrl: record.jobBoardUrl, jobPostUrls });
          if (check.status === "found" || check.status === "none") {
            await saveRoleCheck(record.id, company, check);
            if (check.status === "found") roles += check.roles.length;
          } else if (check.status === "needs-reading" && check.careersUrl) {
            await updateCard(record.id, {
              careersUrl: check.careersUrl,
              jobBoard: check.board,
              jobBoardSlug: check.slug,
              jobBoardGuessed: check.guessed,
            });
          }
          results.push({ id: record.id, company, rows: [], error: check.status === "error" ? (check.message ?? "The website did not load.") : null });
          continue;
        }
        const current = snapshot(record);
        if (!cardNeedsEnrich(current)) {
          results.push({ id: record.id, company, rows: [], error: null });
          continue;
        }
        const research = await researchCompany(company, record.website);
        addUsageInto(usage, research.usage);
        researched += 1;
        delete research.values.openRoles;
        delete research.values.openRolesUrl;
        delete research.sources.openRoles;
        delete research.sources.openRolesUrl;
        results.push({
          id: record.id,
          company,
          error: null,
          rows: planSuggestions({
            selfId: record.id,
            current: current.values,
            meta: current.meta,
            found: research.values,
            sources: research.sources,
            others: owners,
          }),
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : "unknown";
        console.error(`enrich ${step}: ${redactSecret(detail).slice(0, 300)}`);
        const message = publicError(error);
        if (step === "research") fatal = message;
        results.push({ id: record.id, company, rows: [], error: message });
      }
    }

    const cost = (prior?.costUsd ?? 0) + costFromUsage(usage);
    const items = (prior?.items ?? 0) + researched;
    const runId = step === "research" && researched > 0 ? await recordAiRun({ id: prior?.id, kind: "enrich", items, costUsd: cost }) : (prior?.id ?? null);
    return Response.json({ blocked: null, results, cost, items, runId, fatal, roles });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error(`enrich: ${redactSecret(detail).slice(0, 300)}`);
    return Response.json({ error: publicError(error) }, { status: 400 });
  }
}

function snapshot(record: {
  website: string | null;
  companyLinkedin: string | null;
  description: string | null;
  hq: string | null;
  employees: string | null;
  fundingRound: string | null;
  fundingAmount: string | null;
  fundingDate: Date | null;
  investors: string | null;
  remotePolicy: string | null;
  openRoles: string | null;
  openRolesUrl: string | null;
  fieldMeta: string;
}) {
  return valuesFromCard({
    website: record.website,
    companyLinkedin: record.companyLinkedin,
    description: record.description,
    hq: record.hq,
    employees: record.employees,
    fundingRound: record.fundingRound,
    fundingAmount: record.fundingAmount,
    fundingDate: record.fundingDate ? formatInTimeZone(record.fundingDate, TIMEZONE, "yyyy-MM-dd") : null,
    investors: record.investors,
    remotePolicy: record.remotePolicy,
    openRoles: record.openRoles,
    openRolesUrl: record.openRolesUrl,
    fieldMeta: record.fieldMeta,
  });
}

async function websiteOwners(): Promise<WebsiteOwner[]> {
  const records = await db.record.findMany({ select: { id: true, name: true, org: true } }).then((rows) => rows.map(cardView));
  return records.map((record) => ({ id: record.id, company: record.company || record.name, website: record.website }));
}

function companyName(record: { company: string | null; name: string }): string {
  return (record.company || record.name).trim();
}

function publicError(error: unknown): string {
  return plainEnrichError(error);
}
