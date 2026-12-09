// Read-only report for the companies migration (20261208000000_companies).
// It reads the database in TARGET_DATABASE_URL (or DATABASE_URL), runs the
// grouping rules from src/lib/company-groups.ts on the old card columns, and
// checks the migration put every card in the same company. It writes nothing.
//
// Run: npx tsx scripts/companies-report.ts
import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";
import { COMPANY_FIELDS, groupCompanies, parseAliases, pickCompanyValues, type GroupCard } from "../src/lib/company-groups";

if (!process.env.TARGET_DATABASE_URL) config({ path: ".env.local" });
const url = process.env.TARGET_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("No database URL. Set DATABASE_URL in .env.local.");
console.log(`database host (read only): ${new URL(url).hostname}`);

const sql = neon(url);

type OldCard = Record<string, unknown> & {
  id: string;
  name: string;
  company: string | null;
  website: string | null;
  aliases: string;
  hq: string | null;
  fundingRound: string | null;
  fundingAmount: string | null;
  investors: string | null;
  updatedAt: Date;
  companyId: string;
};

async function main() {
  const cards = (await sql`SELECT * FROM "Record" ORDER BY id`) as OldCard[];
  const companies = (await sql`SELECT * FROM "Company"`) as ({ id: string; name: string; domain: string | null } & Record<string, unknown>)[];
  const [people] = (await sql`SELECT count(*)::int AS total, count("companyId")::int AS linked FROM "Person"`) as { total: number; linked: number }[];
  const [drafts] = (await sql`SELECT count(*)::int AS n FROM "Draft"`) as { n: number }[];
  const [alerts] = (await sql`SELECT count(*)::int AS n FROM "RoleAlert"`) as { n: number }[];

  const groupCards: GroupCard[] = cards.map((card) => ({
    id: card.id,
    name: card.name,
    company: card.company,
    website: card.website,
    aliases: parseAliases(card.aliases),
    hq: card.hq,
    fundingRound: card.fundingRound,
    fundingAmount: card.fundingAmount,
    investors: card.investors,
    updatedAt: new Date(card.updatedAt),
  }));
  const { groups, report } = await groupCompanies(groupCards);

  const companyName = new Map(companies.map((company) => [company.id, company.name]));
  const expected = new Map<string, string>();
  for (const group of groups) for (const id of group.cardIds) expected.set(id, group.id);
  const mismatches = cards.filter((card) => expected.get(card.id) !== card.companyId);

  const byId = new Map(cards.map((card) => [card.id, card]));
  const companyById = new Map(companies.map((company) => [company.id, company]));
  const show = (value: unknown) => (value instanceof Date ? value.toISOString() : value == null ? "" : String(value).trim());
  const valueMismatches: string[] = [];
  for (const group of groups) {
    const company = companyById.get(group.id);
    if (!company) {
      valueMismatches.push(`${group.name}: company missing`);
      continue;
    }
    const members = group.cardIds.map((id) => byId.get(id)!).map((card) => ({ ...card, updatedAt: new Date(card.updatedAt) }));
    const { values } = pickCompanyValues(members, COMPANY_FIELDS as never);
    for (const field of COMPANY_FIELDS) {
      const picked = values as Record<string, unknown>;
      const want = field === "jobBoardGuessed" ? show(picked[field] ?? false) : show(picked[field]);
      if (want !== show(company[field])) valueMismatches.push(`${group.name} / ${field}`);
    }
  }
  const fieldConflicts: { company: string; field: string; values: string[] }[] = [];
  const shared: { company: string; cards: string[] }[] = [];
  for (const group of groups) {
    if (group.cardIds.length < 2) continue;
    const members = group.cardIds.map((id) => byId.get(id)!).map((card) => ({ ...card, updatedAt: new Date(card.updatedAt) }));
    shared.push({ company: group.name, cards: members.map((card) => card.name) });
    const { conflicts } = pickCompanyValues(members, COMPANY_FIELDS as never);
    for (const conflict of conflicts) fieldConflicts.push({ company: group.name, ...conflict });
  }

  const line = (text: string) => console.log(text);
  line("");
  line("Counts");
  line(`  cards: ${cards.length}`);
  line(`  companies created: ${companies.length} (rules expect ${groups.length})`);
  line(`  cards linked to a company: ${cards.filter((card) => card.companyId).length} of ${cards.length}`);
  line(`  people linked to a company: ${people.linked} of ${people.total}`);
  line(`  drafts copied to the Draft table: ${drafts.n}`);
  line(`  role alerts: ${alerts.n}`);
  line(`  cards in a different company than the rules expect: ${mismatches.length}`);
  for (const card of mismatches) line(`    ${card.name}: got ${companyName.get(card.companyId) ?? card.companyId}`);
  line(`  company field values that differ from the newest card: ${valueMismatches.length}`);
  for (const item of valueMismatches) line(`    ${item}`);
  line("");
  line(`Companies shared by 2+ cards: ${shared.length}`);
  for (const item of shared) line(`  ${item.company}: ${item.cards.join(" | ")}`);
  line("");
  line(`Empty company name, named after the card: ${report.emptyNameCards.length}`);
  for (const item of report.emptyNameCards) line(`  ${item.name}`);
  line("");
  line(`Shared-host websites, grouped by name instead: ${report.sharedHostCards.length}`);
  for (const item of report.sharedHostCards) line(`  ${item.name} (${item.host})`);
  line("");
  line(`Same name, different domains, kept separate: ${report.sameNameDifferentDomains.length}`);
  for (const item of report.sameNameDifferentDomains) line(`  ${item.name}: ${item.domains.join(", ")}`);
  line("");
  line(`Name match blocked by HQ, funding or investors, kept separate: ${report.blockedByConflict.length}`);
  for (const item of report.blockedByConflict) line(`  ${item.name}: ${item.reason}`);
  line("");
  line(`Name matches more than one domain company, kept separate: ${report.ambiguousName.length}`);
  for (const item of report.ambiguousName) line(`  ${item.name}: ${item.domains.join(", ")}`);
  line("");
  line(`Field conflicts inside a company (newest card's value kept): ${fieldConflicts.length}`);
  for (const item of fieldConflicts) line(`  ${item.company} / ${item.field}: ${item.values.join(" vs ")}`);
}

void main();
