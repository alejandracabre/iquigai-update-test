"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { undoLeadVerdict, verdictOnSuggestion } from "@/app/actions/lead-quality";
import { acceptInterviewSuggestion, acceptSuggestion, dismissSuggestion } from "@/app/actions/suggestions";
import { LeadScoreMark } from "@/components/LeadScoreMark";
import { LeadVerdict } from "@/components/LeadVerdict";
import { usePipelineLabels, useSecondPipeline } from "@/components/PipelineProvider";
import { CLOSED_REASONS, INTERVIEW_ROUND_TYPES, LOST_REASONS } from "@/lib/constants";

const ROUND_LABELS: Record<(typeof INTERVIEW_ROUND_TYPES)[number], string> = {
  recruiter: "Recruiter",
  hiring_manager: "Hiring manager",
  technical: "Technical",
  case: "Case",
  founder: "Founder",
  panel: "Panel",
  onsite: "Onsite",
  other: "Other",
};

const KIND_LABELS = {
  new_lead: "New lead",
  move_card: "Move card",
  add_interview_round: "Add interview round",
  log_touch: "Log touch",
} as const;

export type InboxKind = keyof typeof KIND_LABELS;

export type InboxItem = {
  id: string;
  kind: InboxKind;
  company: string;
  summary: string;
  when: string;
  quote: string;
  pipeline: "job" | "fractional";
  role: string;
  stage: string;
  closedReason: string;
  interviewer: string;
  leadScore: number | null;
  leadVerdict: string | null;
  leadReasons: string[];
  leadConfidence: string | null;
};

export function SuggestionInbox({ items }: { items: InboxItem[] }) {
  const [notice, setNotice] = useState<{ feedbackId: string; name: string; bad: boolean } | null>(null);
  if (!items.length && !notice) return <p className="text-sm text-ink-muted">No suggestions waiting.</p>;
  return (
    <div className="flex flex-col gap-3">
      {notice ? (
        <p role="status" className="flex items-center gap-3 rounded-lg bg-accent px-4 py-2 text-sm text-on-accent">
          <span>{notice.bad ? `${notice.name} disqualified` : `${notice.name} marked as a good lead`}</span>
          <button
            type="button"
            className="cursor-pointer font-semibold underline"
            onClick={() => {
              const current = notice;
              setNotice(null);
              void undoLeadVerdict(current.feedbackId);
            }}
          >
            Undo
          </button>
        </p>
      ) : null}
      {items.map((item) => (
        <SuggestionRow key={item.id} item={item} onVerdict={setNotice} />
      ))}
    </div>
  );
}

function SuggestionRow({
  item,
  onVerdict,
}: {
  item: InboxItem;
  onVerdict: (notice: { feedbackId: string; name: string; bad: boolean }) => void;
}) {
  const router = useRouter();
  const labels = usePipelineLabels();
  const second = useSecondPipeline();
  const [company, setCompany] = useState(item.company);
  const [role, setRole] = useState(item.role);
  const [pipeline, setPipeline] = useState(item.pipeline);
  const [reason, setReason] = useState(item.closedReason);
  const [summary, setSummary] = useState(item.summary);
  const [type, setType] = useState<(typeof INTERVIEW_ROUND_TYPES)[number]>("recruiter");
  const [interviewer, setInterviewer] = useState(item.interviewer);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const reasons = item.pipeline === "fractional" ? LOST_REASONS : CLOSED_REASONS;

  async function accept() {
    setPending(true);
    setError(null);
    try {
      if (item.kind === "add_interview_round") {
        await acceptInterviewSuggestion({ id: item.id, type, interviewer });
      } else if (item.kind === "new_lead") {
        await acceptSuggestion({ id: item.id, kind: "new_lead", pipeline, company, role });
      } else if (item.kind === "move_card") {
        await acceptSuggestion({ id: item.id, kind: "move_card", closedReason: reason });
      } else {
        await acceptSuggestion({ id: item.id, kind: "log_touch", summary });
      }
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't accept that suggestion.");
    } finally {
      setPending(false);
    }
  }

  async function dismiss() {
    setPending(true);
    setError(null);
    try {
      await dismissSuggestion(item.id);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't dismiss that suggestion.");
    } finally {
      setPending(false);
    }
  }

  const acceptLabel = item.kind === "new_lead" ? "Create card" : item.kind === "move_card" ? "Move card" : item.kind === "log_touch" ? "Log touch" : "Add round";

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-line bg-card p-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{KIND_LABELS[item.kind]}</p>
        <h2 className="flex items-center gap-2 text-base font-semibold">
          {item.company}
          {item.kind === "new_lead" ? (
            <LeadScoreMark score={item.leadScore} verdict={item.leadVerdict} reasons={item.leadReasons} confidence={item.leadConfidence} />
          ) : null}
        </h2>
        <p className="text-sm text-ink">{item.summary}</p>
        <p className="text-sm text-ink-muted">{item.when}</p>
        {item.quote ? <p className="mt-2 text-sm text-ink-muted">{item.quote}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {item.kind === "new_lead" ? (
          <>
            <input value={company} aria-label="Company" className={field} onChange={(event) => setCompany(event.target.value)} />
            <input value={role} aria-label="Role" placeholder="Role" className={field} onChange={(event) => setRole(event.target.value)} />
            <select value={pipeline} aria-label="Pipeline" className={field} onChange={(event) => setPipeline(event.target.value as "job" | "fractional")}>
              <option value="job">{labels.job}</option>
              {second ? <option value="fractional">{labels.fractional}</option> : null}
            </select>
          </>
        ) : null}
        {item.kind === "move_card" ? (
          <select value={reason} aria-label="Reason" className={field} onChange={(event) => setReason(event.target.value)}>
            {reasons.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        ) : null}
        {item.kind === "add_interview_round" ? (
          <>
            <select value={type} aria-label="Round type" className={field} onChange={(event) => setType(event.target.value as (typeof INTERVIEW_ROUND_TYPES)[number])}>
              {INTERVIEW_ROUND_TYPES.map((option) => (
                <option key={option} value={option}>
                  {ROUND_LABELS[option]}
                </option>
              ))}
            </select>
            <input value={interviewer} aria-label="Interviewer" placeholder="Interviewer" className={field} onChange={(event) => setInterviewer(event.target.value)} />
          </>
        ) : null}
        {item.kind === "log_touch" ? (
          <input value={summary} aria-label="Touch summary" className={field} onChange={(event) => setSummary(event.target.value)} />
        ) : null}
        <button type="button" disabled={pending} className="cursor-pointer rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent disabled:opacity-60" onClick={() => void accept()}>
          {acceptLabel}
        </button>
        <button type="button" disabled={pending} className="cursor-pointer rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-60" onClick={() => void dismiss()}>
          Dismiss
        </button>
        {item.kind === "new_lead" ? (
          <LeadVerdict
            pipeline={pipeline}
            pending={pending}
            onGood={async (reasons, note) => {
              const saved = await verdictOnSuggestion({ suggestionId: item.id, pipeline, company, role, verdict: "good", reasons, note });
              onVerdict({ feedbackId: saved.feedbackId, name: company.trim() || item.company, bad: false });
              router.refresh();
            }}
            onBad={async (reasons, note) => {
              const saved = await verdictOnSuggestion({ suggestionId: item.id, pipeline, company, role, verdict: "bad", reasons, note });
              onVerdict({ feedbackId: saved.feedbackId, name: company.trim() || item.company, bad: true });
              router.refresh();
            }}
          />
        ) : null}
      </div>
      {error ? <p className="text-sm text-accent-warm">{error}</p> : null}
    </article>
  );
}

const field = "rounded-lg border border-line bg-card px-2 py-2 text-sm";
