import { connection } from "next/server";
import { checkCompanyRoles } from "@/lib/roles-check";
import { saveRoleCheck } from "@/lib/roles-store";
import { cardView, companyJobPostUrls } from "@/lib/company-store";
import { db } from "@/lib/db";
import { safeEqual } from "@/lib/session";

export const maxDuration = 300;

export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!secret || !token || !safeEqual(token, secret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const records = await db.record.findMany({
    where: { pipeline: "job", stage: { in: ["Lead", "Applied"] }, org: { website: { not: null } } },
    orderBy: { org: { rolesCheckedAt: { sort: "asc", nulls: "first" } } },
    select: { id: true, name: true, org: true },
    distinct: ["companyId"],
    take: 40,
  }).then((rows) => rows.map(cardView));
  let checked = 0;
  let failed = 0;
  const started = Date.now();
  for (const record of records) {
    if (Date.now() - started > 240_000) break;
    const company = record.company || record.name;
    try {
      const result = await checkCompanyRoles({ website: record.website, company, boardUrl: record.jobBoardUrl, jobPostUrls: await companyJobPostUrls(record.companyId) });
      if (result.status === "error" || result.status === "needs-reading" || result.status === "no-website") {
        failed += 1;
        continue;
      }
      await saveRoleCheck(record.id, company, result);
      checked += 1;
    } catch {
      failed += 1;
    }
  }
  return Response.json({ ok: true, checked, failed, queued: records.length });
}
