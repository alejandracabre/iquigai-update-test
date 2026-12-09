export const PROGRESS_STEPS = [
  "Screening",
  "Hiring manager",
  "Take home",
  "Technical",
  "Panel",
  "Final round",
] as const;
export type ProgressStep = (typeof PROGRESS_STEPS)[number];

export const OFFER_STEPS = ["Offer received", "Accepted", "Declined"] as const;
export const FRACTIONAL_PROGRESS_STEPS = ["Intro call", "Proposal", "Fee negotiation", "Contact later"] as const;
export const FRACTIONAL_CLOSED_STEPS = ["Testimonial"] as const;
export type OfferStep = (typeof OFFER_STEPS)[number];

export const FURTHEST_STEPS = [
  "Applied",
  "Screening",
  "Hiring manager",
  "Take home",
  "Technical",
  "Panel",
  "Final round",
  "Offer received",
] as const;
export type FurthestStep = (typeof FURTHEST_STEPS)[number];

const FURTHEST_RANK = new Map<string, number>(FURTHEST_STEPS.map((step, index) => [step, index]));

export function stepRank(step: string | null | undefined): number {
  if (!step) return -1;
  return FURTHEST_RANK.get(step) ?? -1;
}

export function forwardStep(current: string | null | undefined, next: string | null | undefined): string | null {
  if (!next) return current ?? null;
  if (stepRank(next) < 0) return current ?? null;
  if (!current || stepRank(current) < 0) return next;
  return stepRank(next) > stepRank(current) ? next : current;
}

export function stepFromRoundType(type: string): ProgressStep | null {
  switch (type) {
    case "recruiter":
      return "Screening";
    case "hiring_manager":
    case "founder":
      return "Hiring manager";
    case "technical":
      return "Technical";
    case "case":
      return "Take home";
    case "panel":
    case "onsite":
      return "Panel";
    default:
      return null;
  }
}

export function stepFromRoundCount(count: number): ProgressStep {
  if (count <= 1) return "Screening";
  if (count === 2) return "Hiring manager";
  return "Panel";
}

export type RoundForStep = {
  type: string;
  number?: number;
  date?: Date | null;
  interviewer?: string | null;
  questionsAsked?: string | null;
  notes?: string | null;
};

function earliestRecruiterDate(rounds: RoundForStep[]): Date | null {
  let earliest: Date | null = null;
  for (const round of rounds) {
    if (round.type !== "recruiter" || !(round.date instanceof Date)) continue;
    if (!earliest || round.date < earliest) earliest = round.date;
  }
  return earliest;
}

// Type wins. A round with no type uses its number: 1 Screening, 2 Hiring manager, 3 or later Panel.
// A note with no date, such as "waiting", is not a round.
// A person dated before the recruiter screen, with no questions, is that same screen recorded again.
export function stepForRound(round: RoundForStep, recruiterDate: Date | null = null): ProgressStep | null {
  const mapped = stepFromRoundType(round.type);
  if (mapped) return mapped;
  if (!round.number) return null;
  if (round.date == null) return round.date === undefined && !round.notes ? stepFromRoundCount(round.number) : null;
  if (recruiterDate && round.date < recruiterDate && round.interviewer && !round.questionsAsked) return null;
  return stepFromRoundCount(round.number);
}

export function furthestFromRounds(rounds: RoundForStep[]): string | null {
  if (!rounds.length) return null;
  const recruiterDate = earliestRecruiterDate(rounds);
  let best: string | null = null;
  let counted = 0;
  for (const round of rounds) {
    const step = stepForRound(round, recruiterDate);
    if (!step) continue;
    counted += 1;
    best = forwardStep(best, step);
  }
  if (counted) return best;
  if (rounds.every((round) => round.number == null)) return stepFromRoundCount(rounds.length);
  return null;
}

const OPEN_FOR_ROUNDS = new Set(["Lead", "Applied", "New", "Replied", "Screen", "Interviewing", "Final", "In progress"]);

export function applyInterview(input: {
  stage: string;
  step: string | null;
  furthestStep: string | null;
  type: string;
  number?: number;
  date?: Date | null;
}): { stage: string; step: string | null; furthestStep: string | null } | null {
  if (input.stage === "Offer" || input.stage === "Discarded" || input.stage === "Closed") return null;
  if (!OPEN_FOR_ROUNDS.has(input.stage)) return null;
  const mapped =
    stepFromRoundType(input.type) ?? (input.number && input.date ? stepFromRoundCount(input.number) : null);
  if (input.stage === "In progress") {
    if (!mapped) return null;
    const step = forwardStep(input.step, mapped);
    const furthestStep = forwardStep(input.furthestStep, mapped);
    if (step === input.step && furthestStep === input.furthestStep) return null;
    return { stage: "In progress", step, furthestStep };
  }
  const step = mapped ?? "Screening";
  return {
    stage: "In progress",
    step,
    furthestStep: forwardStep(input.furthestStep, step),
  };
}
