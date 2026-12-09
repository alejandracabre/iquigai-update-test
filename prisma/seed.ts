// Fictional demo data for screenshots, tests, and a first look.
// Every company, person, and link here is made up. Cards are marked demo,
// so Settings can delete them in one click.
//
//   npm run seed
//
// It prints the database host first and refuses to write to production.
import { existsSync } from "node:fs";
import { config } from "dotenv";
import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import ws from "ws";
import { PrismaClient } from "../src/generated/prisma/client";
import { assertLocalWriteAllowed } from "../src/lib/database-host";

if (existsSync(".env")) config({ path: ".env" });
if (existsSync(".env.local")) config({ path: ".env.local", override: true });

neonConfig.webSocketConstructor = ws;

type SeedTouch = { daysAgo: number; channel: "email" | "linkedin" | "other"; direction: "in" | "out"; summary: string };
type SeedRound = { type: string; daysFromNow: number; status: "scheduled" | "done"; interviewer?: string };

type SeedCard = {
  pipeline: "job" | "fractional";
  stage: string;
  step?: string;
  furthestStep?: string;
  closedReason?: string;
  name: string;
  company: string;
  role: string;
  origin?: "applied" | "recruiter" | "referral";
  source?: string;
  remote?: string;
  comp?: string;
  rateMonthly?: number;
  nextStep?: string;
  nextStepIn?: number;
  firstContactDaysAgo: number;
  notes?: string;
  touches?: SeedTouch[];
  rounds?: SeedRound[];
};

const cards: SeedCard[] = [
  // Job search
  {
    pipeline: "job", stage: "Lead", name: "Jordan Hale", company: "Northwind Analytics", role: "Senior product manager",
    source: "linkedin", remote: "yes", comp: "150-170k USD", nextStep: "Ask Jordan for a referral", nextStepIn: 2,
    firstContactDaysAgo: 3, notes: "Data tools for retail teams. Hiring two PMs.",
  },
  {
    pipeline: "job", stage: "Lead", name: "Mina Sorensen", company: "Tidewater Robotics", role: "Product manager, platform",
    source: "research", remote: "hybrid", firstContactDaysAgo: 1, notes: "Series B. Careers page lists one platform role.",
  },
  {
    pipeline: "job", stage: "Applied", furthestStep: "Applied", origin: "applied", name: "Riley Cho", company: "Brightpath Studio",
    role: "Product manager", source: "careers_page", remote: "yes", comp: "135k USD", nextStep: "Follow up with the recruiter", nextStepIn: -1,
    firstContactDaysAgo: 16,
    touches: [{ daysAgo: 16, channel: "other", direction: "out", summary: "Applied on the careers page." }],
  },
  {
    pipeline: "job", stage: "Applied", furthestStep: "Applied", origin: "recruiter", name: "Dana Whitfield", company: "Cobalt Ledger",
    role: "Group product manager", source: "linkedin", remote: "yes", nextStep: "Send availability", nextStepIn: 1, firstContactDaysAgo: 4,
    touches: [{ daysAgo: 4, channel: "linkedin", direction: "in", summary: "Recruiter reached out about the payments team." }],
  },
  {
    pipeline: "job", stage: "In progress", step: "Hiring manager", furthestStep: "Hiring manager", origin: "referral",
    name: "Sam Okonkwo", company: "Harborlane", role: "Senior product manager", source: "referral", remote: "yes", comp: "160k USD",
    nextStep: "Prep the hiring manager call", nextStepIn: 3, firstContactDaysAgo: 21,
    touches: [
      { daysAgo: 21, channel: "email", direction: "out", summary: "Friend sent a referral." },
      { daysAgo: 9, channel: "email", direction: "in", summary: "Recruiter booked a screen." },
    ],
    rounds: [
      { type: "recruiter", daysFromNow: -6, status: "done", interviewer: "Lee (recruiter)" },
      { type: "hiring_manager", daysFromNow: 3, status: "scheduled", interviewer: "Priya (VP Product)" },
    ],
  },
  {
    pipeline: "job", stage: "In progress", step: "Take home", furthestStep: "Take home", origin: "applied",
    name: "Avery Lund", company: "Fernhill Health", role: "Product lead, patient app", source: "careers_page", remote: "hybrid",
    nextStep: "Submit the case study", nextStepIn: 0, firstContactDaysAgo: 30,
    rounds: [
      { type: "recruiter", daysFromNow: -18, status: "done" },
      { type: "hiring_manager", daysFromNow: -10, status: "done" },
      { type: "case", daysFromNow: 0, status: "scheduled" },
    ],
  },
  {
    pipeline: "job", stage: "Offer", step: "Offer received", furthestStep: "Offer received", origin: "recruiter",
    name: "Quinn Adler", company: "Paperkite Labs", role: "Principal product manager", source: "linkedin", remote: "yes",
    comp: "185k USD + equity", nextStep: "Reply to the offer", nextStepIn: 2, firstContactDaysAgo: 45,
    rounds: [
      { type: "recruiter", daysFromNow: -38, status: "done" },
      { type: "hiring_manager", daysFromNow: -30, status: "done" },
      { type: "panel", daysFromNow: -20, status: "done" },
    ],
  },
  {
    pipeline: "job", stage: "Discarded", closedReason: "Rejected", furthestStep: "Technical", origin: "applied",
    name: "Alex Marin", company: "Copperline", role: "Technical product manager", source: "careers_page", remote: "no",
    firstContactDaysAgo: 60, notes: "Feedback: wanted deeper infrastructure experience.",
  },
  {
    pipeline: "job", stage: "Discarded", closedReason: "Ghosted", furthestStep: "Screening", origin: "recruiter",
    name: "Morgan Ellery", company: "Quillstone", role: "Product manager", source: "linkedin", remote: "yes",
    firstContactDaysAgo: 50, notes: "No reply after the screen.",
  },

  // Freelance and consulting
  {
    pipeline: "fractional", stage: "Lead", name: "Remy Ellison", company: "Lumen Field", role: "Fractional product lead",
    source: "referral", rateMonthly: 6000, nextStep: "Send a first note", nextStepIn: 1, firstContactDaysAgo: 2,
  },
  {
    pipeline: "fractional", stage: "Contacted", name: "Casey Nguyen", company: "Kindred Workshop", role: "Product advisor",
    source: "linkedin", firstContactDaysAgo: 15,
    touches: [{ daysAgo: 15, channel: "linkedin", direction: "out", summary: "Sent a short intro." }],
  },
  {
    pipeline: "fractional", stage: "In progress", step: "Proposal", name: "Taylor Brooks", company: "Moss and Birch",
    role: "Interim head of product", source: "referral", rateMonthly: 9000, nextStep: "Send the proposal", nextStepIn: 1,
    firstContactDaysAgo: 12,
    touches: [{ daysAgo: 5, channel: "other", direction: "out", summary: "Intro call. They need a roadmap in 6 weeks." }],
  },
  {
    pipeline: "fractional", stage: "Closed", step: "Testimonial", name: "Jamie Patel", company: "Waystation Co",
    role: "Fractional product lead", source: "referral", rateMonthly: 7500, firstContactDaysAgo: 120,
    notes: "Three month engagement. Asked for a testimonial.",
  },
  {
    pipeline: "fractional", stage: "Lost", closedReason: "Budget", name: "Robin Hale", company: "Fieldnote Studio",
    role: "Consulting partner", source: "linkedin", firstContactDaysAgo: 40, notes: "Paused until next quarter.",
  },
];

function daysFromNow(days: number): Date {
  const date = new Date();
  date.setUTCHours(15, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

async function main() {
  assertLocalWriteAllowed();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const db = new PrismaClient({ adapter: new PrismaNeon({ connectionString }) });
  const { createCard, updateCard } = await import("../src/lib/company-store");

  try {
    for (const card of cards) {
      const touches = card.touches ?? [];
      const rounds = card.rounds ?? [];
      const pastDates = [
        ...touches.map((touch) => -touch.daysAgo),
        ...rounds.filter((round) => round.daysFromNow <= 0).map((round) => round.daysFromNow),
      ];
      const lastTouch = pastDates.length ? Math.max(...pastDates) : -card.firstContactDaysAgo;

      const data = {
        pipeline: card.pipeline,
        stage: card.stage,
        step: card.step ?? null,
        furthestStep: card.furthestStep ?? null,
        closedReason: card.closedReason ?? null,
        name: card.name,
        company: card.company,
        role: card.role,
        origin: card.pipeline === "job" ? (card.origin ?? null) : null,
        source: card.source ?? null,
        remote: card.remote ?? null,
        comp: card.comp ?? null,
        rateMonthly: card.rateMonthly ?? null,
        website: `https://${slug(card.company)}.example.com`,
        nextStep: card.nextStep ?? null,
        nextStepDate: card.nextStepIn === undefined ? null : daysFromNow(card.nextStepIn),
        firstContactDate: daysFromNow(-card.firstContactDaysAgo),
        lastTouchDate: daysFromNow(lastTouch),
        notes: card.notes ?? null,
        demo: true,
      };

      const existing = await db.record.findFirst({ where: { demo: true, pipeline: card.pipeline, org: { name: card.company } } });
      const record = existing ? await updateCard(existing.id, data, db) : await createCard(data, db);

      await db.touch.deleteMany({ where: { recordId: record.id } });
      await db.interviewRound.deleteMany({ where: { recordId: record.id } });
      if (touches.length) {
        await db.touch.createMany({
          data: touches.map((touch) => ({
            recordId: record.id,
            date: daysFromNow(-touch.daysAgo),
            channel: touch.channel,
            direction: touch.direction,
            summary: touch.summary,
          })),
        });
      }
      if (rounds.length) {
        await db.interviewRound.createMany({
          data: rounds.map((round, index) => ({
            recordId: record.id,
            number: index + 1,
            type: round.type,
            date: daysFromNow(round.daysFromNow),
            status: round.status,
            interviewer: round.interviewer ?? null,
          })),
        });
      }
      console.log(`${existing ? "updated" : "created"} ${card.pipeline} ${card.stage}: ${card.company}`);
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
