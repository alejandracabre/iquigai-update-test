"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { loadRecordPanel, moveStage, updateRecord } from "@/app/actions/records";
import { CardLinks } from "@/components/CardLinks";
import { EnrichFlow } from "@/components/EnrichFlow";
import { DraftActions } from "@/components/DraftActions";
import { JourneyTimeline } from "@/components/JourneyTimeline";
import { MovePipelineControl } from "@/components/MovePipeline";
import { MatchRate } from "@/components/MatchRate";
import { PmRoles, type PmRolePatch } from "@/components/PmRoles";
import { absorbUrlFields, displayCompany, linkedinSearchHref, looksLikeUrl } from "@/lib/card-links";
import { usePipelineLabels } from "@/components/PipelineProvider";
import { CLOSED_REASONS, LOST_REASONS, TIMEZONE, stagesFor } from "@/lib/constants";
import { torontoNoon } from "@/lib/dates";
import { ENRICH_FIELDS, cardNeedsEnrich, fieldNote, metaAfterEdits, valuesFromCard, type EnrichField, type EnrichPatch, type FieldMetaEntry } from "@/lib/enrich";
import type { JourneyPatch } from "@/app/actions/journey";
import type { BoardCard } from "@/lib/board";
import { linkParts, safeHref } from "@/lib/links";
import { DRAFT_KINDS, readDrafts } from "@/lib/mcp-fill";
import { stepChoices, type PipelineUndo } from "@/lib/pipeline-move";

const SIZE_KEY = "ale-crm-record-size";
const PRESETS = { S: 640, M: 900, L: 1200 } as const;

type Panel = Awaited<ReturnType<typeof loadRecordPanel>>;
type DiscardIntent = "close" | "move";

export function RecordDrawer({
  card,
  duplicateOf,
  onMergeDuplicate,
  onClose,
  onSaved,
  onMoved,
  onRemove,
}: {
  card: BoardCard;
  duplicateOf?: { title: string; stage: string } | null;
  onMergeDuplicate?: () => void;
  onClose: () => void;
  onSaved: (card: BoardCard) => void;
  onMoved: (next: BoardCard, undo: PipelineUndo) => void;
  onRemove: (id: string) => void;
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
  const [baseline, setBaseline] = useState(() =>
    snapshot(placed.company ?? "", placed.name, card.role ?? "", card.stage, labelFor(card), card.nextStep ?? "", dateInput(card.nextStepDate), card.notes ?? "", placed.website ?? "", card.companyLinkedin ?? "", card.jobPostUrl ?? "", card.description ?? "", card.fundingRound ?? "", dateInput(card.fundingDate), card.fundingAmount ?? "", card.employees ?? "", card.pmCount ?? "", card.matchRate?.toString() ?? "", card.hq ?? "", card.investors ?? "", card.remotePolicy ?? "", card.openRoles ?? "", card.openRolesUrl ?? "", card.jobBoardUrl ?? ""),
  );
  const labels = usePipelineLabels();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [panelFor, setPanelFor] = useState(card.id);
  if (card.id !== panelFor) {
    setPanelFor(card.id);
    setPanel(null);
    setRoleScores([]);
  }
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discard, setDiscard] = useState<DiscardIntent | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const dirty =
    snapshot(company, name, role, stage, label, nextStep, nextStepDate, notes, website, companyLinkedin, jobPostUrl, description, fundingRound, fundingDate, fundingAmount, employees, pmCount, matchRate, hq, investors, remotePolicy, openRoles, openRolesUrl, jobBoardUrl) !==
    baseline;
  const dirtyRef = useRef(dirty);
  const seenUpdate = useRef(card.updatedAt);
  dirtyRef.current = dirty;
  const columns = phone || size.width < 760 ? 1 : 2;
  const title = card.company ? company : name;

  useEffect(() => {
    if (seenUpdate.current === card.updatedAt) return;
    seenUpdate.current = card.updatedAt;
    if (dirtyRef.current) return;
    const nextMatch = card.matchRate?.toString() ?? "";
    const nextJob = card.jobPostUrl ?? "";
    setMatchRate(nextMatch);
    setJobPostUrl(nextJob);
    setBaseline((current) => {
      const values = JSON.parse(current) as string[];
      if (values.length < 23) return current;
      values[10] = nextJob;
      values[17] = nextMatch;
      return JSON.stringify(values);
    });
    setScoredTick((value) => value + 1);
  }, [card.updatedAt, card.matchRate, card.jobPostUrl]);

  useEffect(() => {
    let cancel = false;
    void loadRecordPanel(card.id).then((next) => {
      if (!cancel) setPanel(next);
    }).catch((caught) => {
      if (!cancel) setError(caught instanceof Error && caught.message ? caught.message : "Couldn't load this card.");
    });
    return () => {
      cancel = true;
    };
  }, [card.id]);

  useEffect(() => {
    if (phone) return;
    localStorage.setItem(SIZE_KEY, JSON.stringify(size));
  }, [phone, size]);

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 2500);
    return () => window.clearTimeout(timer);
  }, [saved]);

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
    const reset = absorbUrlFields({ name: card.name, company: card.company, website: card.website });
    setCompany(reset.company ?? "");
    setName(reset.name);
    setRole(card.role ?? "");
    setStage(card.stage);
    setLabel(labelFor(card));
    setNextStep(card.nextStep ?? "");
    setNextStepDate(dateInput(card.nextStepDate));
    setNotes(card.notes ?? "");
    setWebsite(reset.website ?? "");
    setCompanyLinkedin(card.companyLinkedin ?? "");
    setJobPostUrl(card.jobPostUrl ?? "");
    setJobBoardUrl(card.jobBoardUrl ?? "");
    setDescription(card.description ?? "");
    setFundingRound(card.fundingRound ?? "");
    setFundingAmount(card.fundingAmount ?? "");
    setFundingDate(dateInput(card.fundingDate));
    setEmployees(card.employees ?? "");
    setPmCount(card.pmCount ?? "");
    setMatchRate(card.matchRate?.toString() ?? "");
    setHq(card.hq ?? "");
    setInvestors(card.investors ?? "");
    setRemotePolicy(card.remotePolicy ?? "");
    setOpenRoles(card.openRoles ?? "");
    setOpenRolesUrl(card.openRolesUrl ?? "");
    setBaseline(
      snapshot(reset.company ?? "", reset.name, card.role ?? "", card.stage, labelFor(card), card.nextStep ?? "", dateInput(card.nextStepDate), card.notes ?? "", reset.website ?? "", card.companyLinkedin ?? "", card.jobPostUrl ?? "", card.description ?? "", card.fundingRound ?? "", dateInput(card.fundingDate), card.fundingAmount ?? "", card.employees ?? "", card.pmCount ?? "", card.matchRate?.toString() ?? "", card.hq ?? "", card.investors ?? "", card.remotePolicy ?? "", card.openRoles ?? "", card.openRolesUrl ?? "", card.jobBoardUrl ?? ""),
    );
  }

  function applyScore(score: number | null) {
    setMatchRate(score?.toString() ?? "");
    setScoredTick((tick) => tick + 1);
    onSaved({ ...card, matchRate: score });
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
  }

  async function save() {
    if (pending) return;
    const reason = stage === "Discarded" || stage === "Lost" ? label.trim() : "";
    if ((stage === "Discarded" || stage === "Lost") && !reason) {
      setError("Pick a label.");
      return;
    }
    const matchValue = matchRate.trim() ? Number(matchRate) : null;
    setError(null);
    setPending(true);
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
        fieldMeta: nextMeta,
        updatedAt: new Date().toISOString(),
      };
      setBaseline(
        snapshot(company, name, role, stage, label, nextStep, nextStepDate, notes, website, companyLinkedin, jobPostUrl, description, fundingRound, fundingDate, fundingAmount, employees, pmCount, matchRate, hq, investors, remotePolicy, openRoles, openRolesUrl, jobBoardUrl),
      );
      onSaved(nextCard);
      setSaved(true);
      setPending(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save that record.");
      setPending(false);
    }
  }

  function applyRoles(patch: PmRolePatch) {
    const roles = patch.openRoles ?? "";
    const link = patch.openRolesUrl ?? "";
    setOpenRoles(roles);
    setOpenRolesUrl(link);
    setBaseline(
      snapshot(company, name, role, stage, label, nextStep, nextStepDate, notes, website, companyLinkedin, jobPostUrl, description, fundingRound, fundingDate, fundingAmount, employees, pmCount, matchRate, hq, investors, remotePolicy, roles, link, jobBoardUrl),
    );
    onSaved({ ...card, ...patch });
  }

  function applyJourney(patch: JourneyPatch) {
    const nextLabel = patch.stage === "Discarded" || patch.stage === "Lost" ? patch.closedReason ?? "" : patch.step ?? "";
    setStage(patch.stage);
    setLabel(nextLabel);
    setNextStep(patch.nextStep ?? "");
    setNextStepDate(dateInput(patch.nextStepDate));
    setBaseline(
      snapshot(company, name, role, patch.stage, nextLabel, patch.nextStep ?? "", dateInput(patch.nextStepDate), notes, website, companyLinkedin, jobPostUrl, description, fundingRound, fundingDate, fundingAmount, employees, pmCount, matchRate, hq, investors, remotePolicy, openRoles, openRolesUrl, jobBoardUrl),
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
  const findHref = linkedinSearchHref(displayCompany({ company: company || null, name }).title);

  return (
    <div className="fixed inset-0 z-50 bg-ink/40" onMouseDown={requestClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-window-title"
        className={
          phone
            ? "fixed inset-0 flex flex-col bg-card"
            : "fixed left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[12px] bg-card shadow-paper"
        }
        style={phone ? undefined : { width: size.width, height: size.height }}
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
              placeholder="Role"
              onChange={(event) => setRole(event.target.value)}
              className="mt-0.5 w-full bg-transparent text-sm text-ink-muted outline-none"
            />
            <p className="mt-2 flex flex-wrap items-center gap-1 text-[13px] text-ink-muted">
              <span>{pipelineLabel}</span>
              <span>·</span>
              <select aria-label="Stage" className="cursor-pointer bg-transparent" value={stage} onChange={(event) => chooseColumn(event.target.value)}>
                {stagesFor(card.pipeline).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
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
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {error ? <p className="mb-3 text-sm text-accent-warm">{error}</p> : null}
          <div className="mb-5">
            <DraftActions recordId={card.id} company={company || name} nextStep={nextStep || null} />
            <SavedDrafts drafts={card.drafts} />
          </div>
          <div className="grid gap-8" style={{ gridTemplateColumns: columns === 2 ? "1fr 1fr" : "1fr" }}>
            <section className="flex flex-col gap-5">
              <JourneyTimeline
                recordId={card.id}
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
              <Group title="Notes">
                <NotesBox value={notes} onChange={setNotes} />
              </Group>
            </section>
            <section className="flex flex-col gap-5">
              <h2 className="text-sm font-semibold">Company</h2>
              <Group title="Links">
                <UrlInput label="Website" value={website} onChange={setWebsite} />
                <FieldNote entry={card.fieldMeta.website} />
                <div className="flex flex-col gap-1 text-[13px] text-ink-muted">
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
                  <FieldNote entry={card.fieldMeta.companyLinkedin} />
                </div>
                <UrlInput label="Job post" value={jobPostUrl} onChange={setJobPostUrl} />
                <UrlInput
                  label="Job board URL"
                  value={jobBoardUrl}
                  onChange={setJobBoardUrl}
                  placeholder="Paste the company's job board link (Greenhouse, Lever, Ashby...)"
                />
                <UrlInput label="Open roles" value={openRolesUrl} onChange={setOpenRolesUrl} />
              </Group>
              <Group title="About">
                <Field label="What they do">
                  <textarea className={`${inputClass} min-h-20`} value={description} onChange={(event) => setDescription(event.target.value)} />
                  <FieldNote entry={card.fieldMeta.description} />
                </Field>
              </Group>
              <Group title="Funding">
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
              </Group>
              <Group title="Team">
                <Field label="Employees">
                  <input className={inputClass} value={employees} onChange={(event) => setEmployees(event.target.value)} />
                  <FieldNote entry={card.fieldMeta.employees} />
                </Field>
                <Field label="Remote policy">
                  <input className={inputClass} value={remotePolicy} onChange={(event) => setRemotePolicy(event.target.value)} />
                  <FieldNote entry={card.fieldMeta.remotePolicy} />
                </Field>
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
                <MatchRate recordId={card.id} onScored={applyScore} />
              </Group>
              <Group title="Place">
                <Field label="HQ">
                  <input className={inputClass} value={hq} onChange={(event) => setHq(event.target.value)} />
                  <FieldNote entry={card.fieldMeta.hq} />
                </Field>
                <Field label="Investors">
                  <input className={inputClass} value={investors} onChange={(event) => setInvestors(event.target.value)} />
                  <FieldNote entry={card.fieldMeta.investors} />
                </Field>
              </Group>
              <Group title="Contacts">
                {panel && panel.contacts.length === 0 ? <p className="text-sm text-ink-muted">No contacts yet.</p> : null}
                <ul className="flex flex-col gap-2">
                  {panel?.contacts.map((contact) => (
                    <li key={contact.id} className="text-sm">
                      {contact.linkedinUrl ? (
                        <a href={contact.linkedinUrl} target="_blank" rel="noopener" className="text-ink hover:text-accent">
                          {contact.name}
                        </a>
                      ) : (
                        contact.name
                      )}
                      {contact.position ? <span className="text-ink-muted"> · {contact.position}</span> : null}
                    </li>
                  ))}
                </ul>
              </Group>
            </section>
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
        {saved ? (
          <p role="status" className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-lg bg-accent px-4 py-2 text-sm text-on-accent">
            Saved
          </p>
        ) : null}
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

const inputClass = "w-full rounded-lg border border-line bg-card px-2 py-1.5 text-sm";
const quietButton = "cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[13px] font-semibold">{title}</h3>
      {children}
    </div>
  );
}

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

function SavedDrafts({ drafts }: { drafts?: string }) {
  const saved = readDrafts(drafts);
  const shown = DRAFT_KINDS.filter((kind) => saved[kind]);
  if (!shown.length) return null;
  return (
    <div className="mt-3 flex flex-col gap-2 text-sm">
      {shown.map((kind) => (
        <p key={kind}>
          <span className="font-semibold">{kind}. </span>
          {saved[kind]}
        </p>
      ))}
    </div>
  );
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
