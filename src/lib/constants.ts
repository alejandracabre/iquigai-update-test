import { crmBrand } from "@/lib/config";

export const PIPELINES = ["job", "fractional"] as const;
export type Pipeline = (typeof PIPELINES)[number];

export function pipelineLabels(): Record<Pipeline, string> {
  const brand = crmBrand();
  return { job: brand.jobLabel, fractional: brand.fractionalLabel };
}

export const DISCARDED_STAGE = "Discarded" as const;

export const STAGES = {
  job: ["Lead", "Applied", "In progress", "Offer", DISCARDED_STAGE],
  fractional: ["Lead", "Contacted", "In progress", "Closed", "Lost"],
} as const;

export type Stage = (typeof STAGES)[Pipeline][number];

export const CLOSED_REASONS = [
  "Rejected",
  "Ghosted",
  "No response",
  "Not eligible",
  "Withdrew",
  "Role closed",
  "Parked",
] as const;
export type ClosedReason = (typeof CLOSED_REASONS)[number];

export const ORIGINS = ["applied", "recruiter", "referral"] as const;
export type Origin = (typeof ORIGINS)[number];

export const OUTREACH_FORMATS = ["inmail", "linkedin_message", "connection_note", "email"] as const;
export type OutreachFormat = (typeof OUTREACH_FORMATS)[number];

export const CONNECTION_STATUSES = ["none", "requested", "connected"] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export const INTERVIEW_ROUND_TYPES = [
  "recruiter",
  "hiring_manager",
  "technical",
  "case",
  "founder",
  "panel",
  "onsite",
  "other",
] as const;
export type InterviewRoundType = (typeof INTERVIEW_ROUND_TYPES)[number];

export const INTERVIEW_STATUSES = ["scheduled", "done", "cancelled"] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];

export const TASK_STATUSES = ["todo", "doing", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const RECORD_TYPES = ["in_house", "agency", "exec_search", "client"] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const SOURCES = ["linkedin", "gmail", "referral"] as const;
export type Source = (typeof SOURCES)[number];

export const REMOTE_OPTIONS = ["yes", "hybrid", "onsite"] as const;
export type RemoteOption = (typeof REMOTE_OPTIONS)[number];

export const LOST_REASONS = ["No response", "Not a fit", "Budget", "Went elsewhere", "Ghosted"] as const;
export type LostReason = (typeof LOST_REASONS)[number];

export const INACTIVE_STAGES = [DISCARDED_STAGE, "Closed", "Lost"] as const;
export type InactiveStage = (typeof INACTIVE_STAGES)[number];

export const RESEARCH_SOURCES = ["funding research", "applications sheet", "outreach sheet"] as const;
export type ResearchSource = (typeof RESEARCH_SOURCES)[number];

export const TOUCH_CHANNELS = ["email", "linkedin", "call", "meeting", "other"] as const;
export type TouchChannel = (typeof TOUCH_CHANNELS)[number];

export const TIMEZONE = "America/Toronto";

export function isPipeline(value: string): value is Pipeline {
  return (PIPELINES as readonly string[]).includes(value);
}

export function stagesFor(pipeline: Pipeline): readonly string[] {
  return STAGES[pipeline];
}

export function isInactiveStage(stage: string): boolean {
  return (INACTIVE_STAGES as readonly string[]).includes(stage);
}

export function isInactiveRecord(stage: string, step: string | null | undefined): boolean {
  if (isInactiveStage(stage)) return true;
  return stage === "Offer" && (step === "Accepted" || step === "Declined");
}
