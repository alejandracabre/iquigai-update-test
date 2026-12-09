"use client";

import { useEffect, useRef, useState } from "react";
import { improveLeadScore, loadLeadPanel, saveLeadScore, scoreLeadNow, undoLeadScore } from "@/app/actions/lead-score";
import { handoffPrompt } from "@/lib/ai-handoff";
import { crmBrand } from "@/lib/config";
import { errorText } from "@/lib/error-text";
import {
  ANSWER_CHOICES,
  leadHeadline,
  leadImproveHandoff,
  leadWord,
  pipelineNote,
  scoredByLabel,
  type ImproveStep,
  type LeadAnswer,
  type LeadPanel,
} from "@/lib/lead-score-panel";

type Props = {
  recordId: string;
  cardName: string;
  pipeline: string;
  labels: { job: string; fractional: string };
  score: number | null;
  verdict: string | null;
  // "line" sits under the card name and opens the panel on click.
  // "section" shows the panel open, inside a drawer section.
  variant?: "line" | "section";
};

const link = "cursor-pointer text-sm font-semibold text-accent disabled:text-ink-muted";
const field = "rounded-lg border border-line bg-card px-2 py-1 text-sm text-ink";

export function LeadScore({ recordId, cardName, pipeline, labels, score, verdict, variant = "line" }: Props) {
  const [open, setOpen] = useState(variant === "section");
  const [panel, setPanel] = useState<LeadPanel | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownScore = panel ? panel.score : score;
  const shownVerdict = panel ? panel.verdict : verdict;

  async function ensure() {
    if (panel || loading) return;
    setLoading(true);
    try {
      setPanel(await loadLeadPanel(recordId));
    } catch (caught) {
      setError(errorText(caught, "Couldn't load the lead score."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (variant !== "section") return;
    let live = true;
    void loadLeadPanel(recordId)
      .then((next) => live && setPanel(next))
      .catch((caught) => live && setError(errorText(caught, "Couldn't load the lead score.")));
    return () => {
      live = false;
    };
  }, [variant, recordId]);

  return (
    <div className={variant === "line" ? "mt-1" : ""}>
      {variant === "line" ? (
        <button
          type="button"
          aria-expanded={open}
          className="cursor-pointer text-[13px] text-ink-muted hover:text-accent"
          onClick={() => {
            setOpen(!open);
            void ensure();
          }}
        >
          {leadHeadline(shownScore, shownVerdict)}
        </button>
      ) : null}
      {open ? (
        <div className={variant === "line" ? "mt-2 rounded-lg border border-line bg-card p-3" : ""}>
          {panel ? (
            <PanelBody recordId={recordId} cardName={cardName} pipeline={pipeline} labels={labels} panel={panel} onPanel={setPanel} />
          ) : (
            <p className="text-sm text-ink-muted">{error ?? "Loading the lead score..."}</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function PanelBody({
  recordId,
  cardName,
  pipeline,
  labels,
  panel,
  onPanel,
}: {
  recordId: string;
  cardName: string;
  pipeline: string;
  labels: { job: string; fractional: string };
  panel: LeadPanel;
  onPanel: (panel: LeadPanel) => void;
}) {
  const hasKey = crmBrand().hasAiKey;
  const [mode, setMode] = useState<"view" | "edit" | "improve">("view");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  async function run(task: () => Promise<LeadPanel>, fallback: string) {
    setPending(true);
    setError(null);
    try {
      onPanel(await task());
      setMode("view");
    } catch (caught) {
      setError(errorText(caught, fallback));
    } finally {
      setPending(false);
    }
  }

  function copy(prompt: string, key: string) {
    void navigator.clipboard.writeText(prompt).then(() => setCopied(key));
  }

  const note = pipelineNote(panel.scorePipeline, pipeline, labels);
  const word = leadWord(panel.score, panel.verdict);

  return (
    <div className="flex flex-col gap-2 text-sm">
      {panel.score != null ? (
        <p className="flex flex-wrap items-baseline gap-2">
          <span className="text-2xl font-semibold text-ink">{panel.score}</span>
          {word ? <span className="text-ink">{word}</span> : null}
          <span className="text-xs text-ink-muted">
            {scoredByLabel(panel.scoredBy, panel.scoredAt)}
            {note ? ` ${note}` : ""}
          </span>
        </p>
      ) : (
        <p className="text-ink-muted">Not scored yet.</p>
      )}
      {panel.reasons.length ? (
        <ul className="flex flex-col gap-0.5">
          {panel.reasons.map((reason) => (
            <li key={reason} className="text-ink">
              {reason}
            </li>
          ))}
        </ul>
      ) : null}
      {panel.questions.length ? (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Open questions</p>
          <ul className="mt-0.5 flex flex-col gap-0.5">
            {panel.questions.map((question) => (
              <li key={question} className="text-ink">
                {question}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {panel.answers.length ? (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Your answers</p>
          <ul className="mt-0.5 flex flex-col gap-0.5">
            {panel.answers.map((item) => (
              <li key={item.question} className="text-ink">
                {item.question} <span className="font-semibold">{item.answer}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {mode === "view" ? (
        <div className="flex flex-wrap items-center gap-3">
          {panel.score == null ? (
            hasKey ? (
              <button type="button" className={link} disabled={pending} onClick={() => void run(() => scoreLeadNow(recordId), "Couldn't score this card.")}>
                {pending ? "Scoring..." : "Score"}
              </button>
            ) : (
              <button type="button" className={link} onClick={() => copy(handoffPrompt("lead", { recordId, company: cardName }), "score")}>
                {copied === "score" ? "Copied. Paste it in your AI" : "Copy prompt"}
              </button>
            )
          ) : hasKey ? (
            <button type="button" className={link} onClick={() => setMode("improve")}>
              Improve this score
            </button>
          ) : (
            <button
              type="button"
              className={link}
              title="Copies a prompt for Claude, ChatGPT, or Cursor with the CRM connected."
              onClick={() => copy(leadImproveHandoff({ id: recordId, name: cardName }), "improve")}
            >
              {copied === "improve" ? "Copied. Paste it in your AI" : "Improve with your AI"}
            </button>
          )}
          <button type="button" className="cursor-pointer text-sm text-ink-muted hover:text-accent" onClick={() => setMode("edit")}>
            Edit
          </button>
          {panel.canUndo ? (
            <button type="button" className="cursor-pointer text-sm text-ink-muted hover:text-accent" disabled={pending} onClick={() => void run(() => undoLeadScore(recordId), "Couldn't undo that.")}>
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
      {mode === "edit" ? <EditScore panel={panel} pending={pending} onCancel={() => setMode("view")} onSave={(score, verdict, reasons) => void run(() => saveLeadScore({ id: recordId, score, verdict, reasons, openQuestions: [], answers: [], by: "you" }), "Couldn't save that score.")} /> : null}
      {mode === "improve" ? (
        <Improve
          recordId={recordId}
          panel={panel}
          onCancel={() => setMode("view")}
          onSaved={(next) => {
            onPanel(next);
            setMode("view");
          }}
        />
      ) : null}
      {error ? <p className="text-accent-warm">{error}</p> : null}
    </div>
  );
}

function EditScore({
  panel,
  pending,
  onSave,
  onCancel,
}: {
  panel: LeadPanel;
  pending: boolean;
  onSave: (score: number, verdict: "good" | "bad", reasons: string[]) => void;
  onCancel: () => void;
}) {
  const [score, setScore] = useState(panel.score?.toString() ?? "");
  const [verdict, setVerdict] = useState<"good" | "bad">(panel.verdict === "bad" ? "bad" : "good");
  const [reasons, setReasons] = useState(panel.reasons.join("\n"));
  const number = Number(score);
  const valid = score.trim() !== "" && Number.isInteger(number) && number >= 0 && number <= 100;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line p-2">
      <div className="flex flex-wrap gap-2">
        <input aria-label="Lead score" inputMode="numeric" className={`${field} w-20`} value={score} onChange={(event) => setScore(event.target.value)} />
        <select aria-label="Verdict" className={field} value={verdict} onChange={(event) => setVerdict(event.target.value === "bad" ? "bad" : "good")}>
          <option value="good">good</option>
          <option value="bad">bad</option>
        </select>
      </div>
      <textarea aria-label="Reasons, one per line" className={field} rows={3} value={reasons} onChange={(event) => setReasons(event.target.value)} />
      <div className="flex gap-3">
        <button type="button" className={link} disabled={!valid || pending} onClick={() => onSave(number, verdict, reasons.split("\n"))}>
          Save
        </button>
        <button type="button" className="cursor-pointer text-sm text-ink-muted" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// Improve this score: up to 3 questions, one at a time, then the new score
// next to the old one. Nothing changes until Save.
function Improve({ recordId, panel, onCancel, onSaved }: { recordId: string; panel: LeadPanel; onCancel: () => void; onSaved: (panel: LeadPanel) => void }) {
  const [answers, setAnswers] = useState<LeadAnswer[]>([]);
  const [step, setStep] = useState<ImproveStep | null>(null);
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  async function next(list: LeadAnswer[]) {
    setPending(true);
    setError(null);
    try {
      setStep(await improveLeadScore(recordId, list));
      setTyped("");
    } catch (caught) {
      // Drop the question that was answered, so it is not shown and answered twice.
      setStep(null);
      setError(errorText(caught, "Couldn't improve the score."));
    } finally {
      setPending(false);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void next([]);
    // Runs once when Improve opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function answer(value: string) {
    if (step?.kind !== "question" || !value.trim()) return;
    const list = [...answers, { question: step.question, answer: value.trim(), at: new Date().toISOString() }];
    setAnswers(list);
    void next(list);
  }

  async function save() {
    if (step?.kind !== "result") return;
    setPending(true);
    setError(null);
    try {
      onSaved(await saveLeadScore({ id: recordId, score: step.score, verdict: step.verdict, reasons: step.reasons, openQuestions: step.openQuestions, answers, by: "app" }));
    } catch (caught) {
      setError(errorText(caught, "Couldn't save the new score."));
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line p-2" aria-live="polite">
      {answers.length ? (
        <ul className="flex flex-col gap-0.5 text-ink-muted">
          {answers.map((item) => (
            <li key={item.question}>
              {item.question} <span className="font-semibold text-ink">{item.answer}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {pending ? <p className="text-ink-muted" role="status">Thinking...</p> : null}
      {!pending && step?.kind === "question" ? (
        <div className="flex flex-col gap-2">
          <p className="font-semibold text-ink">
            Question {answers.length + 1}: {step.question}
          </p>
          <div className="flex flex-wrap gap-2">
            {ANSWER_CHOICES.map((choice) => (
              <button key={choice} type="button" className="cursor-pointer rounded-full border border-line px-3 py-1 text-sm text-ink hover:border-accent" onClick={() => answer(choice)}>
                {choice}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              answer(typed);
            }}
          >
            <input aria-label="Your answer" className={`${field} min-w-0 flex-1`} placeholder="Or type an answer" value={typed} onChange={(event) => setTyped(event.target.value)} />
            <button type="submit" className={link} disabled={!typed.trim()}>
              Answer
            </button>
          </form>
        </div>
      ) : null}
      {!pending && step?.kind === "result" ? (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-line p-2">
              <p className="text-xs text-ink-muted">Old</p>
              <p className="text-lg font-semibold text-ink-muted">
                {panel.score ?? "none"} {leadWord(panel.score, panel.verdict) ?? ""}
              </p>
            </div>
            <div className="rounded-lg border border-accent p-2">
              <p className="text-xs text-ink-muted">New</p>
              <p className="text-lg font-semibold text-ink">
                {step.score} {step.verdict}
              </p>
            </div>
          </div>
          {step.reasons.length ? (
            <ul className="flex flex-col gap-0.5">
              {step.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
          {step.openQuestions.length ? (
            <div className="text-xs text-ink-muted">
              <p>Still open:</p>
              <ul className="list-disc pl-4">
                {step.openQuestions.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <button type="button" className={link} onClick={() => void save()}>
              Save
            </button>
            <button type="button" className="cursor-pointer text-sm text-ink-muted" onClick={onCancel}>
              Keep the old one
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="text-accent-warm">
          {error}{" "}
          <button type="button" className="cursor-pointer underline" onClick={() => void next(answers)}>
            Try again
          </button>{" "}
          <button type="button" className="cursor-pointer underline" onClick={onCancel}>
            Close
          </button>
        </p>
      ) : null}
      {!pending && step?.kind === "question" ? (
        <button type="button" className="self-start cursor-pointer text-xs text-ink-muted" onClick={onCancel}>
          Cancel
        </button>
      ) : null}
    </div>
  );
}
