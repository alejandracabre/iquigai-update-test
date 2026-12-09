"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { loadCardStamp, loadRecordPanel, moveStage, updateRecord } from "@/app/actions/records";
import { CardLinks } from "@/components/CardLinks";
import { CardPeople, type CardPerson } from "@/components/CardPeople";
import { EnrichFlow } from "@/components/EnrichFlow";
import { DraftsSection } from "@/components/DraftsSection";
import { GmailDraftButtons } from "@/components/GmailDraftButtons";
import { JourneyTimeline } from "@/components/JourneyTimeline";
import { MovePipelineControl } from "@/components/MovePipeline";
import { MatchRate } from "@/components/MatchRate";
import { LeadScore } from "@/components/LeadScore";
import { DrawerErrorBoundary } from "@/components/DrawerErrorBoundary";
import { JobDescription } from "@/components/JobDescription";
import { PmRoles, type PmRolePatch } from "@/components/PmRoles";
import { absorbUrlFields, displayCompany, linkedinSearchHref, looksLikeUrl } from "@/lib/card-links";
import { usePipelineLabels, useSecondPipeline } from "@/components/PipelineProvider";
import { logJourneyActivity } from "@/app/actions/journey";
import { ACTIVITY_TYPES, touchIcon, type ActivityType } from "@/lib/card-journey";
import { crmBrand } from "@/lib/config";
import { CLOSED_REASONS, LOST_REASONS, TIMEZONE, stagesFor } from "@/lib/constants";
import { formatDisplayDate, torontoNoon, torontoTodayInput } from "@/lib/dates";
import { ENRICH_FIELDS, cardNeedsEnrich, fieldNote, metaAfterEdits, valuesFromCard, type EnrichField, type EnrichPatch, type FieldMetaEntry } from "@/lib/enrich";
import type { JourneyPatch } from "@/app/actions/journey";
import type { BoardCard } from "@/lib/board";
import { linkParts, safeHref } from "@/lib/links";
import { moveButtonLabel, stepChoices, type PipelineUndo } from "@/lib/pipeline-move";
import { errorText } from "@/lib/error-text";
import { browserCardCheckEnv, startCardCheck } from "@/lib/card-check";
import { mergeIncoming } from "@/lib/card-sync";
import { EMPTY_TEXT } from "@/lib/drawer-empty";
import { countSummary, jobPostSummary, matchSummary, nextStepSummary, notesSummary, readSections, sectionOpen, writeSections, type SectionId } from "@/lib/drawer-sections";
import { SAVED_MS, nextSaveStatus, saveStatusText, type SaveEvent, type SaveStatus } from "@/lib/save-status";

const SIZE_KEY = "ale-crm-record-size";
const MOVE_OPTION = "__move";
const PRESETS = { S: 640, M: 900, L: 1200 } as const;

type Panel = Awaited<ReturnType<typeof loadRecordPanel>>;
type DiscardIntent = "close" | "move";

type RecordDrawerProps = Parameters<typeof RecordDrawerBody>[0];

// The card window. A failure while drawing shows a plain message, not a raw
// React error.
export function RecordDrawer(props: RecordDrawerProps) {
  return (
    <DrawerErrorBoundary onClose={props.onClose}>
      <RecordDrawerBody {...props} />
    </DrawerErrorBoundary>
  );
}

function RecordDrawerBody({
  card,
  duplicateOf,
  onMergeDuplicate,
  onClose,
  onSaved,
  onMoved,
  onRemove,
  onOpenCard,
  onStale,
  bottomReserve = 0,
}: {
  card: BoardCard;
  duplicateOf?: { title: string; stage: string } | null;
  onMergeDuplicate?: () => void;
  onClose: () => void;
  onSaved: (card: BoardCard) => void;
  onMoved: (next: BoardCard, undo: PipelineUndo) => void;
  onRemove: (id: string) => void;
  onOpenCard?: (id: string, pipeline: string) => void;
  // Called when the card changed somewhere else, so the board reloads it.
  onStale?: () => void;
  // Space in px kept free at the bottom of the screen for the toast tray.
  bottomReserve?: number;
}) {
  const placed = absorbUrlFields({ name: card.name, company: card.company, website: card.website });
  const phone = useSyncExternalStore(subscribePhone, phoneNow, () => false);
  const [size, setSize] = useState(readSize);
  const [company, setCompany] = useState(placed.company ?? "");
  const [name, setName] = useState(placed.name);
  const [role, setRole] = useState(card.role ?? "");
  const [stage, setStage] = useState(card.stage);
  const [label, setLabel] = useState(labelFor(card));
  const [nextStep, setNextStep] = useState(card.nextStep ?? "");
  const [nextStepDate, setNextStepDate] = useState(dateInput(card.nextStepDate));
  const [notes, setNotes] = useState(card.notes ?? "");
  const [website, setWebsite] = useState(placed.website ?? "");
  const [companyLinkedin, setCompanyLinkedin] = useState(card.companyLinkedin ?? "");
  const [jobPostUrl, setJobPostUrl] = useState(card.jobPostUrl ?? "");
  const [jobBoardUrl, setJobBoardUrl] = useState(card.jobBoardUrl ?? "");
  const [description, setDescription] = useState(card.description ?? "");
  const [fundingRound, setFundingRound] = useState(card.fundingRound ?? "");
  const [fundingAmount, setFundingAmount] = useState(card.fundingAmount ?? "");
  const [fundingDate, setFundingDate] = useState(dateInput(card.fundingDate));
  const [employees, setEmployees] = useState(card.employees ?? "");
  const [pmCount, setPmCount] = useState(card.pmCount ?? "");
  const [matchRate, setMatchRate] = useState(card.matchRate?.toString() ?? "");
  const [roleScores, setRoleScores] = useState<{ url: string; score: number | null; reasons: string[]; missing: string[]; cost: number | null }[]>([]);
  const [scoredTick, setScoredTick] = useState(0);
  const [hq, setHq] = useState(card.hq ?? "");
  const [investors, setInvestors] = useState(card.investors ?? "");
  const [remotePolicy, setRemotePolicy] = useState(card.remotePolicy ?? "");
  const [openRoles, setOpenRoles] = useState(card.openRoles ?? "");
  const [openRolesUrl, setOpenRolesUrl] = useState(card.openRolesUrl ?? "");
  const [pitch, setPitch] = useState(card.pitch ?? "");
  const [baseline, setBaseline] = useState(() => snapshot(...cardValues(card)));

  const labels = usePipelineLabels();
  const second = useSecondPipeline();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [contacts, setContacts] = useState<CardPerson[]>([]);
  const [journeyTick, setJourneyTick] = useState(0);
  // Bumped when the job description changes, so the match reloads and runs.
  const [jdTick, setJdTick] = useState(0);
  const [jdSaved, setJdSaved] = useState(card.hasJobText);
  const [panelFor, setPanelFor] = useState(card.id);
  if (card.id !== panelFor) {
    setPanelFor(card.id);
    setPanel(null);
    setContacts([]);
    setRoleScores([]);
  }
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ state: "idle" });
  const pending = saveStatus.state === "saving";
  const [panelFailed, setPanelFailed] = useState(false);
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discard, setDiscard] = useState<DiscardIntent | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [sections, setSections] = useState<Record<string, boolean>>({});
  const [linkedinEdit, setLinkedinEdit] = useState(false);
  const dirty =
    snapshot(company, name, role, stage, label, nextStep, nextStepDate, notes, website, companyLinkedin, jobPostUrl, description, fundingRound, fundingDate, fundingAmount, employees, pmCount, matchRate, hq, investors, remotePolicy, openRoles, openRolesUrl, jobBoardUrl, pitch) !==
    baseline;
  const dirtyRef = useRef(dirty);
  const seenUpdate = useRef(`${card.pipeline}|${card.stage}|${card.step ?? ""}|${card.closedReason ?? ""}|${card.updatedAt}`);
  const localNow = snapshot(company, name, role, stage, label, nextStep, nextStepDate, notes, website, companyLinkedin, jobPostUrl, description, fundingRound, fundingDate, fundingAmount, employees, pmCount, matchRate, hq, investors, remotePolicy, openRoles, openRolesUrl, jobBoardUrl, pitch);
  const localRef = useRef(localNow);
  const baselineRef = useRef(baseline);
  localRef.current = localNow;
  baselineRef.current = baseline;
  dirtyRef.current = dirty;
  const columns = phone || size.width < 760 ? 1 : size.width < 1100 ? 2 : 3;
  const title = card.company ? company : name;
  const sharedBy = panel?.company.sharedBy ?? card.companyCardCount;

  // A newer copy of this card arrived (a save here, a move, the MCP, a sync).
  // Untouched fields take the new values at once, so the header never shows a
  // stale pipeline or stage. Edited fields keep the edit and we ask to reload.
  const cardStamp = `${card.pipeline}|${card.stage}|${card.step ?? ""}|${card.closedReason ?? ""}|${card.updatedAt}`;
  useEffect(() => {
    if (seenUpdate.current === cardStamp) return;
    seenUpdate.current = cardStamp;
    const merged = mergeIncoming(JSON.parse(baselineRef.current) as string[], JSON.parse(localRef.current) as string[], cardValues(card));
    if (!merged.changed) return;
    applyValues(merged.values);
    setBaseline(snapshot(...merged.baseline));
    if (merged.askReload) setChangedElsewhere(true);
    setScoredTick((value) => value + 1);
    setJourneyTick((value) => value + 1);
    // applyValues only calls state setters, which are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardStamp]);

  // Look for changes made somewhere else while this window is open.
  const staleRef = useRef(onStale);
  staleRef.current = onStale;
  useEffect(() => {
    let stop = false;
    let known: string | null = null;
    async function look() {
      try {
        const stamp = await loadCardStamp(card.id);
        if (stop || !stamp) return;
        if (known && stamp !== known) staleRef.current?.();
        known = stamp;
      } catch {
        return;
      }
    }
    // Paused while the tab is hidden; checks once when it comes back.
    const stopCheck = startCardCheck(() => void look(), browserCardCheckEnv());
    return () => {
      stop = true;
      stopCheck();
    };
  }, [card.id]);

  useEffect(() => {
    let cancel = false;
    void loadRecordPanel(card.id).then((next) => {
      if (cancel) return;
      setPanel(next);
      setContacts(next.people);
      setPanelFailed(false);
    }).catch(() => {
      if (!cancel) setPanelFailed(true);
    });
    return () => {
      cancel = true;
    };
  }, [card.id]);

  useEffect(() => {
    // Read after mount so the server render and the first client render match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSections(readSections());
  }, []);

  function section(id: SectionId) {
    return {
      open: sectionOpen(sections, id),
      onToggle: () =>
        setSections((current) => {
          const next = { ...current, [id]: !sectionOpen(current, id) };
          writeSections(next);
          return next;
        }),
    };
  }

  useEffect(() => {
    if (phone) return;
    try {
      localStorage.setItem(SIZE_KEY, JSON.stringify(size));
    } catch {
      // Storage can be off in private windows.
    }
  }, [phone, size]);

  useEffect(() => {
    if (saveStatus.state !== "saved") return;
    const timer = window.setTimeout(() => setSaveStatus((current) => nextSaveStatus(current, { type: "clear" })), SAVED_MS);
    return () => window.clearTimeout(timer);
  }, [saveStatus]);

  function markSave(event: SaveEvent) {
    setSaveStatus((current) => nextSaveStatus(current, event));
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
        return;
      }
      if (event.key !== "Escape") return;
      if (discard) setDiscard(null);
      else requestClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function reloadPanel() {
    try {
      const next = await loadRecordPanel(card.id);
      setPanel(next);
      setContacts(next.people);
      setPanelFailed(false);
    } catch {
      setPanelFailed(true);
    }
  }

  function requestClose() {
    if (dirty) setDiscard("close");
    else onClose();
  }

  function confirmDiscard() {
    if (discard === "move") {
      resetToCard();
      setDiscard(null);
      setMoveOpen(true);
      return;
    }
    onClose();
  }

  function resetToCard() {
    const values = cardValues(card);
    applyValues(values);
    setBaseline(snapshot(...values));
    setChangedElsewhere(false);
  }

  // Order matches snapshot() and cardValues().
  function applyValues(values: string[]) {
    const setters = [setCompany, setName, setRole, setStage, setLabel, setNextStep, setNextStepDate, setNotes, setWebsite, setCompanyLinkedin, setJobPostUrl, setDescription, setFundingRound, setFundingDate, setFundingAmount, setEmployees, setPmCount, setMatchRate, setHq, setInvestors, setRemotePolicy, setOpenRoles, setOpenRolesUrl, setJobBoardUrl, setPitch];
    setters.forEach((set, index) => set(values[index] ?? ""));
  }

  function applyScore(score: number | null) {
    setMatchRate(score?.toString() ?? "");
    setScoredTick((tick) => tick + 1);
    onSaved({ ...card, matchRate: score });
    markSave({ type: "done" });
  }

  function chooseColumn(next: string) {
    setStage(next);
    const options = labelsFor(card.pipeline, next);
    setLabel(options.includes(label) ? label : (options[0] ?? ""));
  }

  function editTitle(value: string) {
    const editingCompany = Boolean(card.company);
    if (!looksLikeUrl(value)) {
      if (editingCompany) setCompany(value);
      else setName(value);
      return;
    }
    const next = absorbUrlFields({
      name: editingCompany ? name : value,
      company: editingCompany ? value : company,
      website: "",
    });
    setName(next.name);
    setCompany(next.company ?? "");
    setWebsite(next.website ?? "");
  }

  function enrichValue(field: EnrichField): string {
    const values: Record<EnrichField, string> = {
      website: website.trim(),
      companyLinkedin: companyLinkedin.trim(),
      description: description.trim(),
      hq: hq.trim(),
      employees: employees.trim(),
      fundingRound: fundingRound.trim(),
      fundingAmount: fundingAmount.trim(),
      fundingDate,
      investors: investors.trim(),
      remotePolicy: remotePolicy.trim(),
      openRoles: openRoles.trim(),
      openRolesUrl: openRolesUrl.trim(),
    };
    return values[field];
  }

  function applyEnrich(patch: EnrichPatch) {
    setWebsite(patch.website ?? "");
    setCompanyLinkedin(patch.companyLinkedin ?? "");
    setDescription(patch.description ?? "");
    setHq(patch.hq ?? "");
    setEmployees(patch.employees ?? "");
    setFundingRound(patch.fundingRound ?? "");
    setFundingAmount(patch.fundingAmount ?? "");
    setFundingDate(patch.fundingDate ? patch.fundingDate.slice(0, 10) : "");
    setInvestors(patch.investors ?? "");
    setRemotePolicy(patch.remotePolicy ?? "");
    setOpenRoles(patch.openRoles ?? "");
    setOpenRolesUrl(patch.openRolesUrl ?? "");
    onSaved({ ...card, ...patch, id: card.id });
    markSave({ type: "done" });
  }

  async function save() {
    if (pending) return;
    const reason = stage === "Discarded" || stage === "Lost" ? label.trim() : "";
    if ((stage === "Discarded" || stage === "Lost") && !reason) {
      markSave({ type: "fail", message: "Pick a label." });
      return;
    }
    const matchValue = matchRate.trim() ? Number(matchRate) : null;
    setError(null);
    markSave({ type: "start" });
    const step = reason ? null : label.trim() || null;
    try {
      if (stage !== card.stage || step !== (card.step ?? null) || (reason || null) !== (card.closedReason ?? null)) {
        await moveStage({ id: card.id, stage, step, closedReason: reason || null, note: null });
      }
      const identity = absorbUrlFields({ name: name.trim() || card.name, company, website });
      const nextMeta = metaAfterEdits(
        card.fieldMeta,
        ENRICH_FIELDS.map(([field]) => ({ field, changed: enrichValue(field) !== storedEnrich(card, field) })),
      );
      await updateRecord({
        id: card.id,
        name: identity.name,
        company: identity.company,
        role,
        notes,
        nextStep,
        nextStepDate: nextStepDate ? torontoNoon(nextStepDate) : null,
        website: identity.website,
        description,
        fundingRound,
        fundingAmount,
        fundingDate: fundingDate ? torontoNoon(fundingDate) : null,
        employees,
        pmCount,
        hq,
        investors,
        companyLinkedin,
        jobPostUrl,
        jobBoardUrl,
        remotePolicy,
        openRoles,
        openRolesUrl,
        pitch,
        fieldMeta: JSON.stringify(nextMeta),
      });
      const nextCard: BoardCard = {
        ...card,
        name: identity.name,
        company: identity.company,
        role: role.trim() || null,
        stage,
        step,
        closedReason: reason || null,
        nextStep: nextStep.trim() || null,
        nextStepDate: nextStepDate ? torontoNoon(nextStepDate).toISOString() : null,
        notes: notes.trim() || null,
        website: identity.website,
        description: description.trim() || null,
        fundingRound: fundingRound.trim() || null,
        fundingAmount: fundingAmount.trim() || null,
        fundingDate: fundingDate ? torontoNoon(fundingDate).toISOString() : null,
        employees: employees.trim() || null,
        pmCount: pmCount.trim() || null,
        matchRate: matchValue,
        hq: hq.trim() || null,
        investors: investors.trim() || null,
        companyLinkedin: companyLinkedin.trim() || null,
        jobPostUrl: jobPostUrl.trim() || null,
        jobBoardUrl: jobBoardUrl.trim() || null,
        remotePolicy: remotePolicy.trim() || null,
        openRoles: openRoles.trim() || null,
        openRolesUrl: openRolesUrl.trim() || null,
        pitch: pitch.trim() || null,
        fieldMeta: nextMeta,
        updatedAt: new Date().toISOString(),
      };
      setBaseline(
        snapshot(company, name, role, stage, label, nextStep, nextStepDate, notes, website, companyLinkedin, jobPostUrl, description, fundingRound, fundingDate, fundingAmount, employees, pmCount, matchRate, hq, investors, remotePolicy, openRoles, openRolesUrl, jobBoardUrl, pitch),
      );
      setChangedElsewhere(false);
      onSaved(nextCard);
      markSave({ type: "done" });
    } catch (caught) {
      // The fields keep what was typed. Only the message changes.
      markSave({ type: "fail", message: errorText(caught, "Couldn't save that record.") });
    }
  }

  function applyRoles(patch: PmRolePatch) {
    const roles = patch.openRoles ?? "";
    const link = patch.openRolesUrl ?? "";
    setOpenRoles(roles);
    setOpenRolesUrl(link);
    setBaseline(
      snapshot(company, name, role, stage, label, nextStep, nextStepDate, notes, website, companyLinkedin, jobPostUrl, description, fundingRound, fundingDate, fundingAmount, employees, pmCount, matchRate, hq, investors, remotePolicy, roles, link, jobBoardUrl, pitch),
    );
    onSaved({ ...card, ...patch });
    markSave({ type: "done" });
  }

  function applyJourney(patch: JourneyPatch) {
    const nextLabel = patch.stage === "Discarded" || patch.stage === "Lost" ? patch.closedReason ?? "" : patch.step ?? "";
    setStage(patch.stage);
    setLabel(nextLabel);
    setNextStep(patch.nextStep ?? "");
    setNextStepDate(dateInput(patch.nextStepDate));
    setBaseline(
      snapshot(company, name, role, patch.stage, nextLabel, patch.nextStep ?? "", dateInput(patch.nextStepDate), notes, website, companyLinkedin, jobPostUrl, description, fundingRound, fundingDate, fundingAmount, employees, pmCount, matchRate, hq, investors, remotePolicy, openRoles, openRolesUrl, jobBoardUrl, pitch),
    );
    onSaved({
      ...card,
      stage: patch.stage,
      step: patch.step,
      furthestStep: patch.furthestStep,
      closedReason: patch.closedReason,
      nextStep: patch.nextStep,
      nextStepDate: patch.nextStepDate,
      lastTouchDate: patch.lastTouchDate,
      updatedAt: new Date().toISOString(),
    });
    markSave({ type: "done" });
  }

  function startResize(event: ReactPointerEvent) {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const start = size;
    function move(next: PointerEvent) {
      setSize(clampSize(start.width + next.clientX - startX, start.height + next.clientY - startY));
    }
    function up() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  const pipelineLabel = labels[card.pipeline];
  const columnScroll = columns === 1 ? "" : "min-h-0 overflow-y-auto pb-4 pr-1";
  const findHref = linkedinSearchHref(displayCompany({ company: company || null, name }).title);

  return (
    <div className="fixed inset-0 z-50 bg-ink/40" onMouseDown={requestClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-window-title"
        className={
          phone
            ? "fixed inset-x-0 top-0 flex flex-col bg-card"
            : "fixed left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[12px] bg-card shadow-paper"
        }
        style={
          phone
            ? { bottom: bottomReserve }
            : {
                width: size.width,
                height: size.height,
                // Centered above the strip kept free for toasts.
                top: `calc((100dvh - ${bottomReserve}px) / 2)`,
                maxHeight: `calc(100dvh - ${bottomReserve}px - 16px)`,
              }
        }
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <input
              id="record-window-title"
              aria-label="Company"
              value={title}
              onChange={(event) => editTitle(event.target.value)}
              className="w-full bg-transparent text-xl font-semibold outline-none"
            />
            <input
              aria-label="Role"
              value={role}
              placeholder="Add the role"
              onChange={(event) => setRole(event.target.value)}
              className="mt-0.5 w-full bg-transparent text-sm text-ink-muted outline-none placeholder:text-ink-muted/60"
            />
            <LeadScore recordId={card.id} cardName={displayCompany(card).title} pipeline={card.pipeline} labels={labels} score={card.leadScore} verdict={card.leadVerdict} />
            <p className="mt-2 flex flex-wrap items-center gap-1 text-[13px] text-ink-muted">
              <span>{pipelineLabel}</span>
              <span>·</span>
              <select
                aria-label="Stage"
                className="cursor-pointer bg-transparent"
                value={stage}
                onChange={(event) => {
                  if (event.target.value === MOVE_OPTION) {
                    if (dirty) setDiscard("move");
                    else setMoveOpen(true);
                    return;
                  }
                  chooseColumn(event.target.value);
                }}
              >
                {stagesFor(card.pipeline).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
                {second ? <option value={MOVE_OPTION}>{moveButtonLabel(card.pipeline, labels)}</option> : null}
              </select>
              {label ? <span>· {label}</span> : null}
            </p>
            {duplicateOf ? (
              <p className="mt-1 text-[13px] text-ink-muted">
                Possible duplicate of {duplicateOf.title} ({duplicateOf.stage})
                <span> · </span>
                <button type="button" className="cursor-pointer text-accent" onClick={onMergeDuplicate}>
                  Merge
                </button>
              </p>
            ) : null}
            <CardLinks
              card={{ website, jobPostUrl, companyLinkedin, company: company || null, name }}
              score={(() => {
                const hit = roleScores.find((item) => item.url === jobPostUrl.trim());
                if (hit && hit.score != null) return { score: hit.score, reasons: hit.reasons, missing: hit.missing, cost: hit.cost };
                return card.matchBadge;
              })()}
            />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <EnrichFlow
              label="Enrich"
              ids={cardNeedsEnrich(valuesFromCard(card)) ? [card.id] : []}
              onPatch={(_id, patch) => applyEnrich(patch)}
              onRemove={onRemove}
            />
            {saveStatus.state === "saved" ? (
              <span role="status" aria-live="polite" className="text-sm font-semibold text-accent">
                Saved
              </span>
            ) : null}
            <button
              type="button"
              disabled={pending}
              className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent disabled:opacity-60"
              onClick={() => void save()}
            >
              {pending ? "Saving..." : "Save"}
            </button>
            <MovePipelineControl
              card={card}
              compact
              hideButton
              open={moveOpen}
              onOpenChange={setMoveOpen}
              onBeforeOpen={() => {
                if (!dirty) return true;
                setDiscard("move");
                return false;
              }}
              onMoved={onMoved}
            />
            {phone ? null : (
              <div className="flex rounded-lg border border-line p-0.5 text-sm" role="group" aria-label="Window size">
                {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={size.width === PRESETS[key]}
                    className={`cursor-pointer rounded-md px-2 py-1 ${size.width === PRESETS[key] ? "bg-accent text-on-accent" : "text-ink"}`}
                    onClick={() => setSize((current) => clampSize(PRESETS[key], current.height))}
                  >
                    {key}
                  </button>
                ))}
              </div>
            )}
            <button type="button" aria-label="Close" className="cursor-pointer rounded-lg px-2 py-1 text-lg leading-none text-ink-muted" onClick={requestClose}>
              ×
            </button>
          </div>
        </header>
        {saveStatus.state === "error" ? (
          <p role="alert" className="shrink-0 border-b border-line bg-accent-warm/10 px-5 py-2 text-sm text-accent-warm">
            {saveStatusText(saveStatus)}
          </p>
        ) : null}
        {changedElsewhere ? (
          <p role="status" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-accent/10 px-5 py-2 text-sm">
            This card changed. Reload?
            <button type="button" className="cursor-pointer font-semibold text-accent" onClick={resetToCard}>
              Reload
            </button>
            <button type="button" className="cursor-pointer text-ink-muted" onClick={() => setChangedElsewhere(false)}>
              Keep my edits
            </button>
          </p>
        ) : null}
        <div className={columns === 1 ? "min-h-0 flex-1 overflow-y-auto px-5 py-4" : "flex min-h-0 flex-1 flex-col px-5 pt-4"}>
          {error ? <p className="mb-3 text-sm text-accent-warm">{error}</p> : null}
          <div className={`mb-5 shrink-0 rounded-lg border border-line px-3 py-2 ${columns === 1 ? "" : "max-h-[45%] overflow-y-auto"}`}>
            <JourneyTimeline
              recordId={card.id}
              reloadKey={journeyTick}
              hideActivity
              compact={columns === 1}
              seed={{
                pipeline: card.pipeline,
                stage: card.stage,
                step: card.step,
                furthestStep: card.furthestStep,
                closedReason: card.closedReason,
                nextStep: card.nextStep,
              }}
              onPatched={applyJourney}
            />
          </div>
          {/* Each column scrolls on its own at M and L, so a short column never
              turns into a blank area while a longer one is scrolled. */}
          <div
            className={columns === 1 ? "grid gap-8" : "grid min-h-0 flex-1 gap-6"}
            style={{ gridTemplateColumns: columns === 3 ? "1.2fr 1fr 1fr" : columns === 2 ? "1.2fr 1fr" : "1fr" }}
          >
            <section aria-labelledby="opportunity-title" className={`flex min-w-0 flex-col gap-5 ${columnScroll}`}>
              <h2 id="opportunity-title" className="text-sm font-semibold">
                Opportunity
              </h2>
              <Section title="Next step" summary={nextStepSummary(nextStep, nextStepDate ? torontoNoon(nextStepDate).toISOString() : null)} {...section("next")}>
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <input aria-label="Next step" className={inputClass} value={nextStep} placeholder="What happens next" onChange={(event) => setNextStep(event.target.value)} />
                  <input aria-label="Next step date" className={inputClass} type="date" value={nextStepDate} onChange={(event) => setNextStepDate(event.target.value)} />
                </div>
              </Section>
              {card.pipeline === "job" ? (
                <Section title="Job description" summary={jobPostSummary(jobPostUrl, jdSaved)} {...section("jd")}>
                  <UrlInput label="Job post" value={jobPostUrl} onChange={setJobPostUrl} placeholder={EMPTY_TEXT.jobPost} />
                  <JobDescription
                    recordId={card.id}
                    url={jobPostUrl}
                    onLoaded={setJdSaved}
                    onSaved={() => {
                      setJdSaved(true);
                      setJdTick((tick) => tick + 1);
                    }}
                  />
                </Section>
              ) : (
                <Section title="Scope" summary={notesSummary(pitch)} {...section("jd")}>
                  <textarea aria-label="Scope" className={`${inputClass} min-h-20`} value={pitch} placeholder={EMPTY_TEXT.scope} onChange={(event) => setPitch(event.target.value)} />
                </Section>
              )}
              {card.pipeline === "job" ? (
                <Section title="Match" summary={matchSummary(matchRate.trim() ? Number(matchRate) : null)} {...section("match")}>
                  <MatchRate key={jdTick} recordId={card.id} cardName={displayCompany(card).title} autoRun={jdTick > 0} onScored={applyScore} />
                </Section>
              ) : (
                <Section title="Lead score" summary={card.leadScore != null ? `${card.leadScore}${card.leadVerdict ? `, ${card.leadVerdict}` : ""}` : "Not scored"} {...section("match")}>
                  <LeadScore variant="section" recordId={card.id} cardName={displayCompany(card).title} pipeline={card.pipeline} labels={labels} score={card.leadScore} verdict={card.leadVerdict} />
                </Section>
              )}
              <ContractSlot />
              {panelFailed ? <LoadFailed onRetry={() => void reloadPanel()} /> : null}
              <Section title="Interview rounds" summary={panel ? countSummary(panel.rounds.length, null) : "Loading..."} {...section("rounds")}>
                {panel?.rounds.length ? (
                  <ul className="flex flex-col gap-1 text-sm">
                    {panel.rounds.map((round) => (
                      <li key={round.id}>
                        <span className="font-medium">Round {round.number}</span>
                        <span className="text-ink-muted">
                          {" "}
                          · {roundLabel(round.type)}
                          {round.interviewer ? ` · ${round.interviewer}` : ""}
                          {round.date ? ` · ${formatDisplayDate(new Date(round.date))}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-ink-muted">{EMPTY_TEXT.rounds}</p>
                )}
              </Section>
              <Section title="Touches" summary={panel ? countSummary(panel.touches.length, panel.touches[0]?.date ?? null) : "Loading..."} {...section("touches")}>
                <Touches
                  recordId={card.id}
                  company={company || name}
                  touches={panel?.touches ?? null}
                  onLogged={(patch) => {
                    applyJourney(patch);
                    setJourneyTick((tick) => tick + 1);
                    void reloadPanel();
                  }}
                />
              </Section>
              <Section title="Drafts" summary={panel ? String(panel.drafts.length) : "Loading..."} {...section("drafts")}>
                <DraftsSection
                  bare
                  recordId={card.id}
                  pipeline={card.pipeline}
                  company={company || name}
                  role={role || null}
                  nextStep={nextStep || null}
                  contacts={contacts.map((person) => ({ id: person.id, name: person.name, email: person.email ?? null }))}
                  drafts={panel?.drafts ?? []}
                  loading={!panel && !panelFailed}
                  onReload={reloadPanel}
                />
              </Section>
              <Section title="Notes" summary={notesSummary(notes)} {...section("notes")}>
                <NotesBox value={notes} onChange={setNotes} />
              </Section>
            </section>
            <div className={columns === 2 ? `flex min-w-0 flex-col gap-8 ${DIVIDER} ${columnScroll}` : "contents"}>
              <section aria-labelledby="company-title" className={`flex min-w-0 flex-col gap-5 ${columns === 3 ? `${DIVIDER} ${columnScroll}` : ""}`}>
                <div>
                  <h2 id="company-title" className="text-sm font-semibold">
                    Company
                  </h2>
                  {sharedBy > 1 ? (
                    <p className="text-xs text-ink-muted">Shared by {sharedBy} cards. Editing here updates every card at this company.</p>
                  ) : null}
                </div>
                <Section title="Basics" summary={[hq, employees ? `${employees} people` : "", remotePolicy].map((item) => item.trim()).filter(Boolean).join(" · ") || "Website, LinkedIn, HQ"} {...section("basics")}>
                <UrlInput label="Website" value={website} onChange={setWebsite} placeholder={EMPTY_TEXT.website} />
                <FieldNote entry={card.fieldMeta.website} />
                <div className="flex flex-col gap-1 text-[13px] text-ink-muted">
                  {companyLinkedin.trim() || linkedinEdit ? (
                    <span className="flex items-end gap-2">
                      <span className="min-w-0 flex-1">
                        <UrlInput label="LinkedIn" value={companyLinkedin} onChange={setCompanyLinkedin} />
                      </span>
                      {findHref ? (
                        <a href={findHref} target="_blank" rel="noopener" className={`${quietButton} shrink-0`}>
                          Find
                        </a>
                      ) : null}
                    </span>
                  ) : (
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-ink">LinkedIn</span>
                      <span>Not found</span>
                      {findHref ? (
                        <a href={findHref} target="_blank" rel="noopener" className={`${quietButton} shrink-0`}>
                          Find
                        </a>
                      ) : null}
                      <button type="button" className="cursor-pointer text-xs text-accent" onClick={() => setLinkedinEdit(true)}>
                        Add
                      </button>
                    </span>
                  )}
                  <FieldNote entry={card.fieldMeta.companyLinkedin} />
                </div>
                <Field label="What they do">
                  <textarea className={`${inputClass} min-h-20`} value={description} placeholder={EMPTY_TEXT.description} onChange={(event) => setDescription(event.target.value)} />
                  <FieldNote entry={card.fieldMeta.description} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="HQ">
                    <input className={inputClass} value={hq} onChange={(event) => setHq(event.target.value)} />
                    <FieldNote entry={card.fieldMeta.hq} />
                  </Field>
                  <Field label="Employees">
                    <input className={inputClass} value={employees} onChange={(event) => setEmployees(event.target.value)} />
                    <FieldNote entry={card.fieldMeta.employees} />
                  </Field>
                </div>
                <Field label="Remote policy">
                  <input className={inputClass} value={remotePolicy} onChange={(event) => setRemotePolicy(event.target.value)} />
                  <FieldNote entry={card.fieldMeta.remotePolicy} />
                </Field>
                </Section>
                <Section title="Funding" summary={[fundingRound, fundingAmount].filter(Boolean).join(" · ") || "None yet"} {...section("funding")}>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Round">
                      <input className={inputClass} value={fundingRound} onChange={(event) => setFundingRound(event.target.value)} />
                      <FieldNote entry={card.fieldMeta.fundingRound} />
                    </Field>
                    <Field label="Amount">
                      <input className={inputClass} value={fundingAmount} onChange={(event) => setFundingAmount(event.target.value)} />
                      <FieldNote entry={card.fieldMeta.fundingAmount} />
                    </Field>
                    <Field label="Date">
                      <input className={inputClass} type="date" value={fundingDate} onChange={(event) => setFundingDate(event.target.value)} />
                    </Field>
                  </div>
                  <Field label="Investors">
                    <input className={inputClass} value={investors} onChange={(event) => setInvestors(event.target.value)} />
                    <FieldNote entry={card.fieldMeta.investors} />
                  </Field>
                </Section>
                <Section title="Hiring" summary={openRoles ? `${openRoles} open roles` : card.openPmRoles != null ? `${card.openPmRoles} PM roles` : "Not checked"} {...section("hiring")}>
                  <UrlInput
                    label="Job board URL"
                    value={jobBoardUrl}
                    onChange={setJobBoardUrl}
                    placeholder="Paste the company's job board link (Greenhouse, Lever, Ashby...)"
                  />
                  <UrlInput label="Open roles" value={openRolesUrl} onChange={setOpenRolesUrl} />
                  <PmRoles
                    recordId={card.id}
                    company={displayCompany(card).title}
                    openPmRoles={card.openPmRoles}
                    openRolesUrl={card.openRolesUrl}
                    careersUrl={card.careersUrl}
                    jobBoardGuessed={card.jobBoardGuessed}
                    rolesCheckedAt={card.rolesCheckedAt}
                    boardUrl={jobBoardUrl}
                    path={card.jobBoardPath}
                    reloadKey={scoredTick}
                    onChecked={applyRoles}
                    onRoles={setRoleScores}
                    onScored={applyScore}
                  />
                  <Field label="PMs found">
                    <input className={inputClass} value={pmCount} onChange={(event) => setPmCount(event.target.value)} />
                  </Field>
                </Section>
                <Section title="Other opportunities" summary={panel ? countSummary(panel.otherCards.length, null) : "Loading..."} {...section("others")}>
                  {panel?.otherCards.length ? (
                    <ul className="flex flex-col gap-1 text-sm">
                      {panel.otherCards.map((other) => (
                        <li key={other.id}>
                          <a
                            href={`/crm/?pipeline=${other.pipeline}&open=${other.id}`}
                            className="text-accent hover:underline"
                            onClick={(event) => {
                              if (!onOpenCard || event.metaKey || event.ctrlKey) return;
                              event.preventDefault();
                              if (dirty) {
                                setError("Save or discard your changes before opening another card.");
                                return;
                              }
                              onOpenCard(other.id, other.pipeline);
                            }}
                          >
                            {other.role || other.name}
                          </a>
                          <span className="text-ink-muted">
                            {" "}
                            · {labels[other.pipeline === "fractional" ? "fractional" : "job"]} · {other.step || other.stage}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-ink-muted">{panel ? "No other cards at this company." : "Loading..."}</p>
                  )}
                </Section>
              </section>
              <section aria-labelledby="contacts-title" className={`flex min-w-0 flex-col gap-3 ${columns === 3 ? `${DIVIDER} ${columnScroll}` : ""}`}>
                <h2 id="contacts-title" className="text-sm font-semibold">
                  Contacts
                </h2>
                {panelFailed ? (
                  <LoadFailed onRetry={() => void reloadPanel()} />
                ) : (
                  <CardPeople recordId={card.id} initial={panel?.people ?? null} onChange={setContacts} />
                )}
              </section>
            </div>
          </div>
        </div>
        {phone ? null : (
          <button
            type="button"
            aria-label="Resize"
            className="absolute bottom-0 right-0 h-4 w-4"
            style={{ cursor: "nwse-resize" }}
            onPointerDown={startResize}
          />
        )}
        {discard ? (
          <div className="absolute inset-0 flex items-center justify-center bg-ink/40">
            <div className="w-72 rounded-[12px] bg-card p-4 shadow-paper">
              <p className="text-sm font-semibold">Discard changes?</p>
              <div className="mt-4 flex gap-2">
                <button type="button" className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent" onClick={confirmDiscard}>
                  Discard
                </button>
                <button type="button" className="cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm" onClick={() => setDiscard(null)}>
                  Keep editing
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

// A soft line between the columns at M and L: border color, 1px, no shadow.
const DIVIDER = "border-l border-line pl-6";
const inputClass = "w-full rounded-lg border border-line bg-card px-2 py-1.5 text-sm";
const quietButton = "cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm";


function storedEnrich(card: BoardCard, field: EnrichField): string {
  if (field === "fundingDate") return dateInput(card.fundingDate);
  const value = card[field];
  return typeof value === "string" ? value.trim() : "";
}

function FieldNote({ entry }: { entry: FieldMetaEntry | undefined }) {
  const text = fieldNote(entry);
  return text ? <span className="text-xs text-ink-muted">{text}</span> : null;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-[13px] text-ink-muted">
      {label}
      {children}
    </label>
  );
}

function UrlInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const href = safeHref(value);
  return (
    <label className="flex flex-col gap-1 text-[13px] text-ink-muted">
      {label}
      <span className="relative block">
        <input className={`${inputClass} ${href ? "pr-16" : ""}`} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${label}`} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-accent">
            Open ↗
          </a>
        ) : null}
      </span>
    </label>
  );
}

function NotesBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editing) field.current?.focus();
  }, [editing]);
  if (value && !editing) {
    return (
      <div
        role="textbox"
        aria-label="Notes"
        tabIndex={0}
        className={`${inputClass} min-h-40 whitespace-pre-wrap`}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) return;
          setEditing(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target === event.currentTarget) setEditing(true);
        }}
      >
        <LinkedText text={value} />
      </div>
    );
  }
  return (
    <textarea
      ref={field}
      aria-label="Notes"
      className={`${inputClass} min-h-40`}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onBlur={() => setEditing(false)}
    />
  );
}

function LinkedText({ text }: { text: string }) {
  return (
    <>
      {linkParts(text).map((part, index) =>
        part.href ? (
          <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" className="text-accent">
            {part.text}
          </a>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

function labelsFor(pipeline: BoardCard["pipeline"], stage: string): string[] {
  if (pipeline === "job" && stage === "Discarded") return [...CLOSED_REASONS];
  if (pipeline === "fractional" && stage === "Lost") return [...LOST_REASONS];
  return [...stepChoices(pipeline, stage)];
}

function labelFor(card: BoardCard): string {
  if (card.stage === "Discarded" || card.stage === "Lost") return card.closedReason ?? "";
  return card.step ?? "";
}

function dateInput(iso: string | null): string {
  if (!iso) return "";
  return formatInTimeZone(new Date(iso), TIMEZONE, "yyyy-MM-dd");
}

// The editable values of a card, in snapshot() order.
function cardValues(card: BoardCard): string[] {
  const placed = absorbUrlFields({ name: card.name, company: card.company, website: card.website });
  return [
    placed.company ?? "",
    placed.name,
    card.role ?? "",
    card.stage,
    labelFor(card),
    card.nextStep ?? "",
    dateInput(card.nextStepDate),
    card.notes ?? "",
    placed.website ?? "",
    card.companyLinkedin ?? "",
    card.jobPostUrl ?? "",
    card.description ?? "",
    card.fundingRound ?? "",
    dateInput(card.fundingDate),
    card.fundingAmount ?? "",
    card.employees ?? "",
    card.pmCount ?? "",
    card.matchRate?.toString() ?? "",
    card.hq ?? "",
    card.investors ?? "",
    card.remotePolicy ?? "",
    card.openRoles ?? "",
    card.openRolesUrl ?? "",
    card.jobBoardUrl ?? "",
    card.pitch ?? "",
  ];
}

function snapshot(...values: string[]): string {
  return JSON.stringify(values);
}

function readSize(): { width: number; height: number } {
  if (typeof window === "undefined") return { width: 900, height: 640 };
  try {
    const parsed = JSON.parse(localStorage.getItem(SIZE_KEY) ?? "") as { width?: unknown; height?: unknown };
    if (typeof parsed.width === "number" && typeof parsed.height === "number") return clampSize(parsed.width, parsed.height);
  } catch {
    return { width: 900, height: 640 };
  }
  return { width: 900, height: 640 };
}

function clampSize(width: number, height: number): { width: number; height: number } {
  const maxWidth = typeof window === "undefined" ? width : window.innerWidth * 0.95;
  const maxHeight = typeof window === "undefined" ? height : window.innerHeight * 0.95;
  return {
    width: Math.round(Math.min(maxWidth, Math.max(600, width))),
    height: Math.round(Math.min(maxHeight, Math.max(420, height))),
  };
}

function subscribePhone(callback: () => void) {
  const media = window.matchMedia("(max-width: 639px)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function phoneNow() {
  return window.matchMedia("(max-width: 639px)").matches;
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <p className="text-sm text-accent-warm">
      {EMPTY_TEXT.loadFailed}{" "}
      <button type="button" className="cursor-pointer font-semibold text-accent" onClick={onRetry}>
        Try again
      </button>
    </p>
  );
}

// Empty slot for the Contract module that comes next. Renders nothing for now.
function ContractSlot() {
  return null;
}

// A collapsible section: the title and a short summary always show.
function Section({ title, summary, open, onToggle, children }: { title: string; summary: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <button type="button" aria-expanded={open} className="flex w-full cursor-pointer items-center gap-2 text-left text-[13px]" onClick={onToggle}>
        <span className="shrink-0 font-semibold">{title}</span>
        <span className="min-w-0 truncate text-ink-muted">{summary}</span>
        <span aria-hidden="true" className={`ml-auto shrink-0 text-ink-muted transition-transform ${open ? "rotate-180" : ""}`}>
          ⌄
        </span>
      </button>
      {open ? <div className="flex flex-col gap-3">{children}</div> : null}
    </div>
  );
}

const ROUND_LABELS: Record<string, string> = {
  recruiter: "Recruiter",
  hiring_manager: "Hiring manager",
  technical: "Technical",
  case: "Case",
  founder: "Founder",
  panel: "Panel",
  onsite: "Onsite",
  other: "Other",
};

function roundLabel(type: string): string {
  return ROUND_LABELS[type] ?? type;
}

function Touches({
  recordId,
  company,
  touches,
  onLogged,
}: {
  recordId: string;
  company: string;
  touches: { id: string; date: string; channel: string; summary: string }[] | null;
  onLogged: (patch: JourneyPatch) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState<ActivityType>("Email");
  const [date, setDate] = useState(torontoTodayInput());
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const list = touches ?? [];
  const shown = all ? list : list.slice(0, 5);

  async function log() {
    setPending(true);
    setError(null);
    try {
      const patch = await logJourneyActivity(recordId, type, date, text);
      setText("");
      setAdding(false);
      onLogged(patch);
    } catch (caught) {
      setError(errorText(caught, "Couldn't log that touch."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      {touches === null ? <p className="text-ink-muted">Loading...</p> : null}
      {touches && !touches.length ? <p className="text-ink-muted">No touches yet.</p> : null}
      {shown.length ? (
        <ul className="flex flex-col gap-1">
          {shown.map((touch) => (
            <li key={touch.id} className="truncate text-[13px]">
              {touchIcon(touch.channel)} {touch.summary}
              <span className="text-ink-muted"> · {formatDisplayDate(new Date(touch.date))}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {list.length > 5 ? (
        <button type="button" className="cursor-pointer self-start text-xs text-accent" onClick={() => setAll((value) => !value)}>
          {all ? "Show fewer" : `Show all ${list.length}`}
        </button>
      ) : null}
      {adding ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line p-2">
          <div className="grid grid-cols-2 gap-2">
            <select aria-label="Touch type" className={inputClass} value={type} onChange={(event) => setType(event.target.value as ActivityType)}>
              {ACTIVITY_TYPES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <input aria-label="Touch date" className={inputClass} type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
          <input aria-label="What happened" className={inputClass} value={text} placeholder="What happened" onChange={(event) => setText(event.target.value)} />
          <div className="flex gap-2">
            <button type="button" disabled={pending || !text.trim()} className={quietButton} onClick={() => void log()}>
              {pending ? "Saving..." : "Add"}
            </button>
            <button type="button" className="cursor-pointer px-2 text-sm text-ink-muted" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={`${quietButton} self-start`} onClick={() => setAdding(true)}>
          Log a touch
        </button>
      )}
      {crmBrand().hasAiKey ? <GmailDraftButtons recordId={recordId} company={company} kinds={["reply"]} /> : null}
      {error ? <p className="text-accent-warm">{error}</p> : null}
    </div>
  );
}
