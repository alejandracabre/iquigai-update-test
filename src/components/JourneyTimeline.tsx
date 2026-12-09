"use client";

import { useEffect, useState } from "react";
import {
  calendarJourneyStep,
  closeJourneyCard,
  createJourneyStep,
  loadJourney,
  logJourneyActivity,
  markJourneyDone,
  markJourneySkipped,
  reopenJourneyStep,
  planJourney,
  saveJourneyDetails,
  type JourneyPatch,
  type JourneyView,
} from "@/app/actions/journey";
import { snoozeFollowUp } from "@/app/actions/follow-ups";
import { ACTIVITY_TYPES, CLOSE_OUTCOMES, closeEntry, defaultTemplate, presentSteps, touchIcon, upcomingItems, type ActivityType, type CardJourney, type CloseOutcome } from "@/lib/card-journey";
import { formatDisplayDate, torontoTodayInput } from "@/lib/dates";
import { errorText } from "@/lib/error-text";
import { readJourneyOpen, writeJourneyOpen } from "@/lib/journey-progress";
import { chipAction, chipState, journeyHeadline, journeyPhases, type ChipState } from "@/lib/journey-phases";

const CHIP_CLASS: Record<ChipState, string> = {
  done: "border-good/40 bg-good/10 text-good",
  current: "border-accent bg-accent font-semibold text-on-accent",
  skipped: "border-line text-ink-muted line-through",
  upcoming: "border-line text-ink-muted",
};

const inputClass = "w-full rounded-lg border border-line bg-card px-2 py-1.5 text-sm";
const quietButton = "cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm";

export function JourneyTimeline({
  recordId,
  seed,
  onPatched,
  reloadKey = 0,
  hideActivity = false,
  compact = false,
}: {
  recordId: string;
  seed: CardJourney;
  onPatched: (patch: JourneyPatch) => void;
  reloadKey?: number;
  hideActivity?: boolean;
  // S size and phones: only the current phase row, plus "Show all steps".
  compact?: boolean;
}) {
  const [view, setView] = useState<JourneyView>(() => templateView(seed));
  const [expanded, setExpanded] = useState(false);
  const [newest, setNewest] = useState(true);
  const [open, setOpen] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offer, setOffer] = useState<JourneyPatch["offerCalendar"]>(null);
  const [activityType, setActivityType] = useState<ActivityType>("Email");
  const [activityDate, setActivityDate] = useState(torontoTodayInput());
  const [activityText, setActivityText] = useState("");
  const [adding, setAdding] = useState(false);
  const [stepName, setStepName] = useState("");
  const [closing, setClosing] = useState(false);
  const [outcome, setOutcome] = useState<CloseOutcome>("Rejected");
  const [closeAt, setCloseAt] = useState(0);
  const [allPhases, setAllPhases] = useState(false);

  const seedKey = [recordId, seed.pipeline, seed.stage, seed.step ?? "", seed.furthestStep ?? "", seed.closedReason ?? "", seed.nextStep ?? ""].join("|");
  const [seenSeed, setSeenSeed] = useState(seedKey);
  if (seedKey !== seenSeed) {
    setSeenSeed(seedKey);
    setView(templateView(seed));
    setError(null);
  }

  useEffect(() => {
    // Read after mount so the server render and the first client render match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setExpanded(readJourneyOpen());
  }, []);

  useEffect(() => {
    let cancel = false;
    void loadJourney(recordId)
      .then((next) => {
        if (!cancel) setView(next);
      })
      .catch((caught) => {
        if (!cancel) setError(caught instanceof Error && caught.message ? caught.message : "Couldn't load the journey.");
      });
    return () => {
      cancel = true;
    };
  }, [recordId, reloadKey, seed.pipeline, seed.stage, seed.step, seed.furthestStep, seed.closedReason, seed.nextStep]);

  async function reload(patch?: JourneyPatch) {
    const next = await loadJourney(recordId);
    setView(next);
    if (patch) onPatched(patch);
  }

  async function run(action: () => Promise<JourneyPatch>) {
    setPending(true);
    setError(null);
    try {
      const patch = await action();
      if (patch.offerCalendar) setOffer(patch.offerCalendar);
      await reload(patch);
    } catch (caught) {
      setError(errorText(caught, "Couldn't update the journey."));
    } finally {
      setPending(false);
    }
  }

  const steps = view.steps;
  const upcoming = upcomingItems(
    view.steps.map((step) => ({
      ...step,
      id: "",
      templateId: null,
      stage: "",
      label: "",
      furthest: "",
      custom: false,
      doneAt: step.doneAt ? new Date(step.doneAt) : null,
      plannedAt: step.plannedAt ? new Date(step.plannedAt) : null,
      roundId: null,
    })),
    view.followUp ? { why: view.followUp.why, due: new Date(view.followUp.due) } : null,
  );

  const headline = journeyHeadline(steps);
  const phases = journeyPhases(seed.pipeline, steps);
  const shownPhases = compact && !allPhases ? phases.filter((phase) => phase.current) : phases;
  function toggle() {
    const next = !expanded;
    setExpanded(next);
    writeJourneyOpen(next);
  }
  function clickChip(step: JourneyView["steps"][number]) {
    if (chipAction(step) === "done") {
      void run(() => markJourneyDone(recordId, step.position, step.plannedAt?.slice(0, 10) || torontoTodayInput()));
    } else {
      void run(() => reopenJourneyStep(recordId, step.position));
    }
  }
  const bar = (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span className="text-sm font-semibold">Journey</span>
        <span className="min-w-0 flex-1 truncate text-[13px] text-ink-muted">{headline}</span>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={`journey-${recordId}`}
          className="shrink-0 cursor-pointer text-xs text-ink-muted"
          onClick={toggle}
        >
          {expanded ? "Hide details" : "Details"}
        </button>
      </div>
      <div className="flex flex-col gap-1.5" aria-label="Journey steps">
        {shownPhases.map((phase) => (
          <div key={phase.name} className="flex flex-wrap items-center gap-1.5">
            <span className="w-20 shrink-0 text-xs font-semibold text-ink-muted">{phase.name}</span>
            {phase.steps.map((step) => {
              const state = chipState(step);
              return (
                <button
                  key={`${step.position}-${step.name}`}
                  type="button"
                  disabled={pending}
                  aria-pressed={state === "done"}
                  aria-label={state === "done" || state === "skipped" ? `Untick ${step.name}` : `Tick ${step.name}`}
                  title={state === "done" || state === "skipped" ? "Click to untick" : "Click to mark done"}
                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs disabled:opacity-60 ${CHIP_CLASS[state]}`}
                  onClick={() => clickChip(step)}
                >
                  {state === "done" ? <span aria-hidden="true">✓ </span> : null}
                  {state === "current" ? <span aria-hidden="true" className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-on-accent align-middle" /> : null}
                  {step.name}
                </button>
              );
            })}
          </div>
        ))}
        {compact && phases.length > 1 ? (
          <button type="button" className="self-start cursor-pointer text-xs text-accent" onClick={() => setAllPhases((value) => !value)}>
            {allPhases ? "Show the current phase" : "Show all steps"}
          </button>
        ) : null}
      </div>
    </div>
  );
  if (!expanded) {
    return (
      <div className="flex flex-col gap-2">
        {bar}
        {error ? <p className="text-sm text-accent-warm">{error}</p> : null}
      </div>
    );
  }

  return (
    <div id={`journey-${recordId}`} className="flex flex-col gap-4">
      {bar}
      <div className="flex justify-end">
        <button type="button" className="text-xs text-ink-muted" onClick={() => setNewest((value) => !value)}>
          {newest ? "Newest activity" : "Oldest activity"}
        </button>
      </div>
      {error ? <p className="text-sm text-accent-warm">{error}</p> : null}
      {offer ? (
        <div className="rounded-lg border border-line bg-card p-3 text-sm">
          <p>Add {offer.name} on {formatDisplayDate(new Date(offer.date))} to Google Calendar?</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className={quietButton}
              onClick={() => {
                const position = offer.position;
                setOffer(null);
                void calendarJourneyStep(recordId, position)
                  .then((result) => setError(result.added ? null : "Google is not connected, so the event was not added."))
                  .catch((caught: unknown) => setError(errorText(caught, "Couldn't add the calendar event.")));
              }}
            >
              Add
            </button>
            <button type="button" className={quietButton} onClick={() => setOffer(null)}>
              Not now
            </button>
          </div>
        </div>
      ) : null}
      {upcoming.length ? (
        <div className="rounded-lg border border-[#C4841D] bg-[#C4841D]/10 px-3 py-2 text-sm">
          {upcoming.map((item) => (
            <p key={`${item.text}-${item.at.toISOString()}`} className="text-[#C4841D]">
              {item.text} · {formatDisplayDate(item.at)}
            </p>
          ))}
          {view.followUp ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={quietButton} onClick={() => void snooze("2")}>
                Snooze 2 days
              </button>
              <button type="button" className={quietButton} onClick={() => void snooze("7")}>
                Snooze 7 days
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      <ol className="ml-2 flex flex-col gap-3 border-l border-line pl-4">
        {steps.map((step) => {
          const touches = touchesFor(view, step.position, newest);
          const stepOpen = open === step.position;
          return (
            <li key={`${step.position}-${step.name}`} className="relative">
              <button
                type="button"
                aria-label={step.status === "done" ? `${step.name} done` : `Mark ${step.name} done`}
                disabled={pending || step.status !== "open"}
                className={`absolute -left-[22px] top-0.5 h-3.5 w-3.5 rounded-full border ${circleClass(step)}`}
                onClick={() => void run(() => markJourneyDone(recordId, step.position, step.plannedAt?.slice(0, 10) || torontoTodayInput()))}
              />
              <div className="min-w-0">
                <button type="button" className="text-left" onClick={() => setOpen(stepOpen ? null : step.position)}>
                  <span className={stepText(step)}>{step.name}</span>
                  {step.doneAt ? <span className="ml-2 text-xs text-ink-muted">{formatDisplayDate(new Date(step.doneAt))}</span> : null}
                  {step.current && step.plannedAt ? <span className="ml-2 text-xs text-accent">{formatDisplayDate(new Date(step.plannedAt))}</span> : null}
                </button>
                {step.status === "open" ? (
                  <button type="button" className="ml-2 text-xs text-ink-muted" onClick={() => void run(() => markJourneySkipped(recordId, step.position))}>
                    Skip
                  </button>
                ) : null}
                {stepOpen ? (
                  <StepEditor
                    step={step}
                    rounds={view.rounds.filter((round) => round.stepName === step.name)}
                    pending={pending}
                    onSave={(input) => void run(() => saveJourneyDetails(recordId, step.position, input))}
                    onPlan={(date, note) => void run(() => planJourney(recordId, step.position, date, note))}
                  />
                ) : null}
                {touches.map((touch) => (
                  <p key={touch.id} className="mt-1 truncate text-xs text-ink-muted">
                    {touchIcon(touch.channel)} {touch.summary} · {formatDisplayDate(new Date(touch.date))}
                  </p>
                ))}
              </div>
            </li>
          );
        })}
        {view.close ? (
          <li className="text-sm">
            <span className="font-medium">{view.close.outcome}</span>
            <span className="text-ink-muted"> at {view.close.stepName}</span>
          </li>
        ) : null}
      </ol>
      {hideActivity ? null : adding ? (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <select className={inputClass} value={activityType} onChange={(event) => setActivityType(event.target.value as ActivityType)}>
              {ACTIVITY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
            <input className={inputClass} type="date" value={activityDate} onChange={(event) => setActivityDate(event.target.value)} />
          </div>
          <input className={inputClass} value={activityText} placeholder="What happened" onChange={(event) => setActivityText(event.target.value)} />
          <button
            type="button"
            className={`${quietButton} self-start`}
            onClick={() =>
              void run(async () => {
                const patch = await logJourneyActivity(recordId, activityType, activityDate, activityText);
                setActivityText("");
                setAdding(false);
                return patch;
              })
            }
          >
            Add
          </button>
        </div>
      ) : (
        <button type="button" className={`${quietButton} self-start`} onClick={() => setAdding(true)}>
          + Add activity
        </button>
      )}
      <div className="flex gap-2">
        <input className={inputClass} value={stepName} placeholder="One-off step" onChange={(event) => setStepName(event.target.value)} />
        <button
          type="button"
          className={`${quietButton} shrink-0`}
          onClick={() =>
            void run(async () => {
              const patch = await createJourneyStep(recordId, stepName);
              setStepName("");
              return patch;
            })
          }
        >
          + Add step
        </button>
      </div>
      {closing ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
          <select className={inputClass} value={outcome} onChange={(event) => setOutcome(event.target.value as CloseOutcome)}>
            {CLOSE_OUTCOMES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select className={inputClass} value={closeAt} onChange={(event) => setCloseAt(Number(event.target.value))}>
            {view.steps.map((step) => (
              <option key={step.position} value={step.position}>
                {step.name}
              </option>
            ))}
          </select>
          <button type="button" className={`${quietButton} self-start`} onClick={() => void run(() => closeJourneyCard(recordId, closeAt, outcome))}>
            Close
          </button>
        </div>
      ) : (
        <button type="button" className={`${quietButton} self-start`} onClick={() => setClosing(true)}>
          Close
        </button>
      )}
    </div>
  );

  async function snooze(preset: "2" | "7") {
    if (!view?.followUp) return;
    setError(null);
    try {
      await snoozeFollowUp({ ...view.followUp, preset });
      await reload();
    } catch (caught) {
      setError(errorText(caught, "Couldn't snooze that follow-up."));
    }
  }
}

function StepEditor({
  step,
  rounds,
  pending,
  onSave,
  onPlan,
}: {
  step: JourneyView["steps"][number];
  rounds: JourneyView["rounds"];
  pending: boolean;
  onSave: (input: { interviewer: string; questions: string; prep: string; note: string; date: string }) => void;
  onPlan: (date: string, note: string) => void;
}) {
  const [date, setDate] = useState(step.plannedAt?.slice(0, 10) ?? step.doneAt?.slice(0, 10) ?? "");
  const [note, setNote] = useState(step.note ?? "");
  const [interviewer, setInterviewer] = useState(step.interviewer ?? rounds[0]?.interviewer ?? "");
  const [questions, setQuestions] = useState(step.questions ?? rounds[0]?.questions ?? "");
  const [prep, setPrep] = useState(step.prep ?? "");
  return (
    <div className="mt-2 flex flex-col gap-2">
      <input aria-label="Planned date" className={inputClass} type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      <input aria-label="Note" className={inputClass} value={note} placeholder="Note" onChange={(event) => setNote(event.target.value)} />
      {step.interview ? (
        <>
          <input aria-label="Interviewer" className={inputClass} value={interviewer} placeholder="Interviewer" onChange={(event) => setInterviewer(event.target.value)} />
          <textarea aria-label="Questions asked" className={`${inputClass} min-h-16`} value={questions} placeholder="Questions asked" onChange={(event) => setQuestions(event.target.value)} />
          <textarea aria-label="Prep sheet" className={`${inputClass} min-h-16`} value={prep} placeholder="Prep sheet" onChange={(event) => setPrep(event.target.value)} />
        </>
      ) : null}
      <button
        type="button"
        disabled={pending}
        className={`${quietButton} self-start`}
        onClick={() => (step.interview ? onSave({ interviewer, questions, prep, note, date }) : onPlan(date, note))}
      >
        Save step
      </button>
    </div>
  );
}

function touchesFor(view: JourneyView, position: number, newest: boolean) {
  const done = view.steps.filter((step) => step.status === "done" && step.doneAt);
  const here = done.find((step) => step.position === position);
  if (!here?.doneAt) {
    const last = [...view.steps].reverse().find((step) => step.status === "done");
    if (last?.position !== position || last.doneAt) return [];
    return newest ? view.touches : [...view.touches].reverse();
  }
  const later = done.filter((step) => step.doneAt && step.doneAt > here.doneAt!).sort((a, b) => (a.doneAt! < b.doneAt! ? -1 : 1))[0];
  const matched = view.touches.filter((touch) => touch.date >= here.doneAt! && (!later?.doneAt || touch.date < later.doneAt));
  return newest ? matched : [...matched].reverse();
}

function templateView(seed: CardJourney): JourneyView {
  const steps = presentSteps(defaultTemplate(seed.pipeline), [], seed);
  return {
    steps: steps.map((step) => ({
      position: step.position,
      name: step.name,
      stage: step.stage,
      custom: step.custom,
      interview: step.interview,
      status: step.status,
      current: step.current,
      doneAt: null,
      plannedAt: null,
      note: null,
      interviewer: null,
      questions: null,
      prep: null,
    })),
    touches: [],
    rounds: [],
    followUp: null,
    close: closeEntry(steps, seed),
  };
}

function circleClass(step: JourneyView["steps"][number]): string {
  if (step.status === "done") return "border-accent bg-accent";
  if (step.status === "skipped") return "border-line bg-card";
  if (step.current) return "border-accent bg-card";
  return "border-line bg-divider";
}

function stepText(step: JourneyView["steps"][number]): string {
  if (step.status === "skipped") return "text-sm text-ink-muted line-through";
  if (step.current) return "text-sm font-semibold text-accent";
  if (step.status === "done") return "text-sm font-medium";
  return "text-sm text-ink-muted";
}
