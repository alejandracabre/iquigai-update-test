import { stepRank } from "@/lib/steps";

export type JourneyTone = "rejected" | "ghosted" | "amber" | "open" | "declined";
export type SourceTone = "cold" | "recruiter" | "referral" | "outreach";

export type JourneyCompany = { id: string; name: string };

export type JourneyExit = {
  label: string;
  tone: JourneyTone;
  companies: JourneyCompany[];
};

export type JourneyStage = {
  id: string;
  label: string;
  reached: number;
  exits: JourneyExit[];
};

export type JourneySource = {
  id: string;
  label: string;
  tone: SourceTone;
  count: number;
};

export type JourneyRecord = {
  id: string;
  stage: string;
  step: string | null;
  furthestStep: string | null;
  closedReason: string | null;
  origin: string | null;
  researchSource: string | null;
  company: string | null;
  name: string;
};

const APPLIED = stepRank("Applied");
const SCREENING = stepRank("Screening");
const HIRING = stepRank("Hiring manager");
const TAKE_HOME = stepRank("Take home");
const TECHNICAL = stepRank("Technical");
const PANEL = stepRank("Panel");
const FINAL = stepRank("Final round");
const OFFER = stepRank("Offer received");

const STAGES: { id: string; label: string; reached: (rank: number) => boolean; stopped: (rank: number) => boolean }[] = [
  { id: "applied", label: "Applications", reached: (rank) => rank >= APPLIED, stopped: (rank) => rank === APPLIED },
  { id: "screening", label: "Screening", reached: (rank) => rank >= SCREENING, stopped: (rank) => rank === SCREENING },
  { id: "hiring", label: "Hiring manager", reached: (rank) => rank >= HIRING, stopped: (rank) => rank === HIRING },
  {
    id: "exercise",
    label: "Take home or Technical",
    reached: (rank) => rank >= TAKE_HOME,
    stopped: (rank) => rank === TAKE_HOME || rank === TECHNICAL,
  },
  { id: "panel", label: "Panel", reached: (rank) => rank >= PANEL, stopped: (rank) => rank === PANEL },
  { id: "final", label: "Final round", reached: (rank) => rank >= FINAL, stopped: (rank) => rank === FINAL },
  { id: "offer", label: "Offers", reached: (rank) => rank >= OFFER, stopped: (rank) => rank >= OFFER },
];

function companyName(record: JourneyRecord): string {
  return record.company?.trim() || record.name;
}

function rejectedLabel(furthestStep: string | null): string {
  if (!furthestStep || furthestStep === "Applied") return "Rejected before an interview";
  if (furthestStep === "Screening") return "Rejected after screening";
  if (furthestStep === "Final round") return "Rejected after final";
  return `Rejected after ${furthestStep.toLowerCase()}`;
}

function exitFor(record: JourneyRecord): { key: string; label: string; tone: JourneyTone } {
  if (record.stage === "In progress" || (record.stage === "Offer" && record.step !== "Declined")) {
    return { key: "open", label: "Still open", tone: "open" };
  }
  if (record.stage === "Offer" && record.step === "Declined") {
    return { key: "declined", label: "Declined", tone: "declined" };
  }
  if (record.stage === "Applied") {
    return { key: "waiting", label: "No answer yet", tone: "ghosted" };
  }
  switch (record.closedReason) {
    case "Rejected":
      return { key: `rejected:${record.furthestStep ?? ""}`, label: rejectedLabel(record.furthestStep), tone: "rejected" };
    case "Ghosted":
      return { key: "ghosted", label: "Ghosted", tone: "ghosted" };
    case "No response":
      return { key: "no-answer", label: "No answer yet", tone: "ghosted" };
    case "Not eligible":
      return { key: "ineligible", label: "Not eligible", tone: "amber" };
    case "Withdrew":
      return { key: "withdrew", label: "Withdrew", tone: "amber" };
    case "Role closed":
      return { key: "role-closed", label: "Role closed", tone: "amber" };
    case "Parked":
      return { key: "parked", label: "Parked", tone: "amber" };
    default:
      return { key: record.closedReason ?? "closed", label: record.closedReason ?? "Closed", tone: "ghosted" };
  }
}

function sourceFor(record: JourneyRecord): JourneySource {
  if (record.researchSource === "outreach sheet") return { id: "outreach", label: "Outreach", tone: "outreach", count: 0 };
  if (record.origin === "recruiter") return { id: "recruiter", label: "Recruiter", tone: "recruiter", count: 0 };
  if (record.origin === "referral") return { id: "referral", label: "Referral", tone: "referral", count: 0 };
  return { id: "applied", label: "Applications", tone: "cold", count: 0 };
}

const SOURCE_ORDER = ["applied", "recruiter", "referral", "outreach"];

export function buildJourney(records: JourneyRecord[]): { sources: JourneySource[]; stages: JourneyStage[] } {
  const applications = records.filter((record) => stepRank(record.furthestStep) >= APPLIED);
  const sources = new Map<string, JourneySource>();
  for (const record of applications) {
    const source = sourceFor(record);
    const current = sources.get(source.id) ?? source;
    current.count += 1;
    sources.set(source.id, current);
  }

  const stages = STAGES.map((stage) => {
    const reached = applications.filter((record) => stage.reached(stepRank(record.furthestStep)));
    const stopped = reached.filter((record) => stage.stopped(stepRank(record.furthestStep)));
    const groups = new Map<string, JourneyExit>();
    for (const record of stopped) {
      const exit = exitFor(record);
      const group = groups.get(exit.key) ?? { label: exit.label, tone: exit.tone, companies: [] };
      group.companies.push({ id: record.id, name: companyName(record) });
      groups.set(exit.key, group);
    }
    const exits = [...groups.values()].map((group) => {
      if (group.tone === "open" && group.companies.length === 1) {
        return { ...group, label: `Still open: ${group.companies[0]?.name ?? "1"}` };
      }
      return group;
    });
    exits.sort((a, b) => b.companies.length - a.companies.length);
    return { id: stage.id, label: stage.label, reached: reached.length, exits };
  });

  return {
    sources: [...sources.values()].sort((a, b) => SOURCE_ORDER.indexOf(a.id) - SOURCE_ORDER.indexOf(b.id)),
    stages,
  };
}
