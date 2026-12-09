"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { restoreLead, saveLeadVerdict } from "@/app/actions/lead-quality";
import { setNextSteps } from "@/app/actions/records";
import { LeadScoreMark } from "@/components/LeadScoreMark";
import { LeadVerdict } from "@/components/LeadVerdict";
import { EnrichFlow } from "@/components/EnrichFlow";
import { ImportLeads } from "@/components/ImportLeads";
import { MatchFlow } from "@/components/MatchRate";
import { usePipelineLabels, useSecondPipeline } from "@/components/PipelineProvider";
import { RESEARCH_SOURCES, STAGES, isInactiveRecord, stagesFor, type Pipeline } from "@/lib/constants";
import { formatDisplayDate, isOnOrBeforeToday, torontoNoon } from "@/lib/dates";
import { isDue, type BoardCard, type BoardPipeline } from "@/lib/board";
import { cardLinkSet, displayCompany } from "@/lib/card-links";
import { cardNeedsEnrich, valuesFromCard, type EnrichPatch } from "@/lib/enrich";
import { moveDestinationLabel } from "@/lib/pipeline-move";
import { errorText } from "@/lib/error-text";

const EXTRA_COLUMNS = [
  ["role", "Role"],
  ["origin", "Origin"],
  ["jobPost", "Job post"],
  ["hiringManager", "Hiring manager"],
  ["live", "Live opportunity"],
  ["hq", "HQ"],
  ["investors", "Investors"],
  ["linkedin", "LinkedIn"],
  ["contacts", "Contacts"],
  ["rounds", "Interview rounds"],
  ["tasks", "Open tasks"],
  ["notes", "Notes"],
] as const;

type ExtraColumn = (typeof EXTRA_COLUMNS)[number][0];
type SortKey =
  | "company"
  | "pipeline"
  | "stage"
  | "match"
  | "fit"
  | "description"
  | "funding"
  | "fundingDate"
  | "employees"
  | "pms"
  | "pmRoles"
  | "pitch"
  | "lastTouch"
  | "nextStep"
  | "source"
  | ExtraColumn;

const emptyExtras: ExtraColumn[] = [];
const COLUMN_KEY = "ale-crm-columns";
const columnListeners = new Set<() => void>();
let extrasSnapshot: ExtraColumn[] = emptyExtras;

function readExtras(): ExtraColumn[] {
  const stored = window.localStorage.getItem(COLUMN_KEY);
  if (!stored) return emptyExtras;
  try {
    const parsed = JSON.parse(stored) as unknown;
    if (!Array.isArray(parsed)) return emptyExtras;
    const allowed = new Set<string>(EXTRA_COLUMNS.map(([key]) => key));
    const next = parsed.filter((key): key is ExtraColumn => typeof key === "string" && allowed.has(key));
    return next.length ? next : emptyExtras;
  } catch {
    return emptyExtras;
  }
}

let columnsLoaded = false;

function subscribeColumns(callback: () => void) {
  columnListeners.add(callback);
  if (!columnsLoaded) {
    columnsLoaded = true;
    const next = readExtras();
    if (next !== extrasSnapshot) {
      extrasSnapshot = next;
      queueMicrotask(callback);
    }
  }
  return () => columnListeners.delete(callback);
}

function writeExtras(next: ExtraColumn[]) {
  extrasSnapshot = next;
  window.localStorage.setItem(COLUMN_KEY, JSON.stringify(next));
  columnListeners.forEach((callback) => callback());
}

export function TableView({
  records,
  pipeline,
  onStageChange,
  onOpen,
  onMovePipeline,
  onPatch,
  onUpdated,
  onRemove,
  onFindDuplicates,
  onReviewDuplicate,
  duplicateIds,
  duplicateCount,
  onDisqualified,
  onRestored,
  initialHideInactive = true,
  focusSearch = false,
  highlightIds = [],
}: {
  records: BoardCard[];
  pipeline: BoardPipeline;
  onStageChange: (card: BoardCard, stage: string) => void;
  onOpen: (card: BoardCard) => void;
  onMovePipeline: (cards: BoardCard[]) => Promise<boolean>;
  onPatch: (id: string, patch: EnrichPatch) => void;
  onUpdated: (ids: string[], patch: { nextStep: string | null; nextStepDate: string | null }) => void;
  onRemove: (id: string) => void;
  onFindDuplicates: () => void;
  onReviewDuplicate: (id: string) => void;
  duplicateIds: Set<string>;
  duplicateCount: number;
  onDisqualified: (card: BoardCard, feedbackId: string) => void;
  onRestored: (card: BoardCard) => void;
  initialHideInactive?: boolean;
  focusSearch?: boolean;
  highlightIds?: string[];
}) {
  const labels = usePipelineLabels();
  const second = useSecondPipeline();
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [source, setSource] = useState("");
  const [matchBand, setMatchBand] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const [hideInactive, setHideInactive] = useState(initialHideInactive);
  const [showDisqualified, setShowDisqualified] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(focusSearch);
  const searchRef = useRef<HTMLInputElement>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const extras = useSyncExternalStore(subscribeColumns, () => extrasSnapshot, () => emptyExtras);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [moveTarget, setMoveTarget] = useState<Pipeline | "choose" | null>(null);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    if (focusSearch) searchRef.current?.focus();
  }, [focusSearch]);

  function toggleExtra(key: ExtraColumn) {
    const next = extras.includes(key) ? extras.filter((item) => item !== key) : [...extras, key];
    writeExtras(next);
  }

  const stages = pipeline === "all" ? [...new Set(Object.values(STAGES).flat())] : stagesFor(pipeline);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = records.filter((card) => {
      if (pipeline !== "all" && card.pipeline !== pipeline) return false;
      if (hideInactive && isInactiveRecord(card.stage, card.step)) return false;
      if (card.disqualifiedAt && !showDisqualified) return false;
      if (dueOnly && !isDue(card)) return false;
      if (stage && card.stage !== stage) return false;
      if (source && card.researchSource !== source) return false;
      if (matchBand && matchBandOf(card) !== matchBand) return false;
      if (!needle) return true;
      const haystack = [card.company, card.name, card.description, card.notes, ...(card.aliases ?? [])].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(needle);
    });
    const key = sort?.key;
    const dir = sort?.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (!key) return defaultSort(a, b);
      return compareValues(valueFor(a, key, labels), valueFor(b, key, labels), dir);
    });
  }, [records, pipeline, query, stage, source, matchBand, dueOnly, hideInactive, showDisqualified, sort, labels]);

  const pickedCards = visible.filter((card) => picked.includes(card.id));
  const allVisiblePicked = visible.length > 0 && visible.every((card) => picked.includes(card.id));

  const enrichIds = useMemo(() => {
    const pool = picked.length ? visible.filter((card) => picked.includes(card.id)) : visible;
    return pool.filter((card) => cardNeedsEnrich(valuesFromCard(card))).map((card) => card.id);
  }, [visible, picked]);

  function togglePick(id: string) {
    setMoveTarget(null);
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function toggleAll() {
    setMoveTarget(null);
    const ids = visible.map((card) => card.id);
    setPicked((current) => (allVisiblePicked ? current.filter((id) => !ids.includes(id)) : [...new Set([...current, ...ids])]));
  }

  function openMove() {
    const jobs = pickedCards.some((card) => card.pipeline === "job");
    const fractional = pickedCards.some((card) => card.pipeline === "fractional");
    if (jobs && fractional) setMoveTarget("choose");
    else if (jobs) setMoveTarget("fractional");
    else if (fractional) setMoveTarget("job");
  }

  async function confirmMove(target: Pipeline) {
    const list = pickedCards.filter((card) => card.pipeline !== target);
    if (!list.length) return;
    setMoving(true);
    const ok = await onMovePipeline(list);
    setMoving(false);
    if (!ok) return;
    const moved = new Set(list.map((card) => card.id));
    setPicked((current) => current.filter((id) => !moved.has(id)));
    setMoveTarget(null);
  }

  function onSort(key: SortKey) {
    setSort((current) => {
      if (!current || current.key !== key) return { key, dir: "asc" };
      return { key, dir: current.dir === "asc" ? "desc" : "asc" };
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="rounded-full border border-line px-3 py-1.5 text-sm md:hidden" onClick={() => setFiltersOpen((open) => !open)}>
          Filters
        </button>
        <button type="button" className="rounded-full border border-line px-3 py-1.5 text-sm" onClick={() => setColumnsOpen((open) => !open)}>
          Columns
        </button>
        <ImportLeads />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showDisqualified} onChange={(event) => setShowDisqualified(event.target.checked)} />
          Show disqualified
        </label>
        <button type="button" className="rounded-full border border-line px-3 py-1.5 text-sm" onClick={onFindDuplicates}>
          Find duplicates{duplicateCount ? ` (${duplicateCount})` : ""}
        </button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={allVisiblePicked} onChange={toggleAll} aria-label="Select all" />
          All
        </label>
        {pickedCards.length ? (
          <button type="button" className="cursor-pointer rounded-full border border-line px-3 py-1.5 text-sm" onClick={openMove}>
            Move to...
          </button>
        ) : null}
        <p className="text-xs text-ink-muted">{visible.length}</p>
        <EnrichFlow
          label={picked.length ? `Enrich missing (${enrichIds.length})` : "Enrich missing"}
          ids={enrichIds}
          onPatch={onPatch}
          onRemove={onRemove}
        />
        <MatchFlow ids={picked} />
        {picked.length ? (
          <NextStepBulk
            count={picked.length}
            onApply={async (nextStep, nextStepDate) => {
              const ids = [...picked];
              await setNextSteps(ids, nextStep, nextStepDate);
              onUpdated(ids, {
                nextStep: nextStep.trim() || null,
                nextStepDate: nextStepDate ? torontoNoon(nextStepDate).toISOString() : null,
              });
            }}
          />
        ) : null}
      </div>
      {moveTarget && pickedCards.length ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {moveTarget === "choose" ? (
            <>
              <span>Move to</span>
              {second && pickedCards.some((card) => card.pipeline === "job") ? (
                <button type="button" className="cursor-pointer rounded-lg border border-line px-3 py-1.5" onClick={() => setMoveTarget("fractional")}>
                  {labels.fractional}
                </button>
              ) : null}
              {pickedCards.some((card) => card.pipeline === "fractional") ? (
                <button type="button" className="cursor-pointer rounded-lg border border-line px-3 py-1.5" onClick={() => setMoveTarget("job")}>
                  {labels.job}
                </button>
              ) : null}
              <button type="button" className="cursor-pointer text-ink-muted" onClick={() => setMoveTarget(null)}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <span>
                Move {pickedCards.filter((card) => card.pipeline !== moveTarget).length}{" "}
                {pickedCards.filter((card) => card.pipeline !== moveTarget).length === 1 ? "card" : "cards"} to {moveDestinationLabel(moveTarget, labels)}. Stages are mapped automatically.
              </span>
              <button
                type="button"
                disabled={moving}
                className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 font-semibold text-on-accent disabled:opacity-60"
                onClick={() => void confirmMove(moveTarget)}
              >
                {moving ? "Moving..." : "Move"}
              </button>
              <button type="button" className="cursor-pointer text-ink-muted" onClick={() => setMoveTarget(null)} disabled={moving}>
                Cancel
              </button>
            </>
          )}
        </div>
      ) : null}
      {columnsOpen ? (
        <div className="flex flex-wrap gap-3 text-sm">
          {EXTRA_COLUMNS.map(([key, label]) => (
            <label key={key} className="flex items-center gap-1">
              <input type="checkbox" checked={extras.includes(key)} onChange={() => toggleExtra(key)} />
              {label}
            </label>
          ))}
        </div>
      ) : null}
      <div className={`${filtersOpen ? "flex" : "hidden"} flex-col gap-2 md:flex md:flex-row md:flex-wrap`}>
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search"
          aria-label="Search"
          className="rounded-lg border border-line px-2 py-1.5 text-sm md:w-56 bg-card"
        />
        <select aria-label="Stage" value={stage} onChange={(event) => setStage(event.target.value)} className="rounded-lg border border-line px-2 py-1.5 text-sm bg-card">
          <option value="">Any stage</option>
          {stages.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select aria-label="Research source" value={source} onChange={(event) => setSource(event.target.value)} className="rounded-lg border border-line px-2 py-1.5 text-sm bg-card">
          <option value="">Any source</option>
          {RESEARCH_SOURCES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select aria-label="Match" value={matchBand} onChange={(event) => setMatchBand(event.target.value)} className="rounded-lg border border-line px-2 py-1.5 text-sm bg-card">
          <option value="">Any match</option>
          <option value="70">70+</option>
          <option value="mid">50 to 69</option>
          <option value="low">Under 50</option>
          <option value="none">No score</option>
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={dueOnly} onChange={(event) => setDueOnly(event.target.checked)} />
          Due only
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={hideInactive} onChange={(event) => setHideInactive(event.target.checked)} />
          Hide inactive
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="min-w-max border-separate border-spacing-0 text-left text-sm">
          <thead>
            <tr>
              <Header label="Company" sortKey="company" sort={sort} onSort={onSort} sticky />
              {pipeline === "all" ? <Header label="Pipeline" sortKey="pipeline" sort={sort} onSort={onSort} /> : null}
              <Header label="Stage" sortKey="stage" sort={sort} onSort={onSort} />
              <Header label="Match" sortKey="match" sort={sort} onSort={onSort} />
              <Header label="Fit" sortKey="fit" sort={sort} onSort={onSort} />
              <Header label="What they do" sortKey="description" sort={sort} onSort={onSort} />
              <Header label="Funding" sortKey="funding" sort={sort} onSort={onSort} />
              <Header label="Funding date" sortKey="fundingDate" sort={sort} onSort={onSort} />
              <Header label="Employees" sortKey="employees" sort={sort} onSort={onSort} />
              <Header label="PMs" sortKey="pms" sort={sort} onSort={onSort} />
              <Header label="PM roles" sortKey="pmRoles" sort={sort} onSort={onSort} />
              <Header label="Pitch" sortKey="pitch" sort={sort} onSort={onSort} />
              <Header label="Last touch" sortKey="lastTouch" sort={sort} onSort={onSort} />
              <Header label="Next step" sortKey="nextStep" sort={sort} onSort={onSort} />
              <Header label="Source" sortKey="source" sort={sort} onSort={onSort} />
              {EXTRA_COLUMNS.filter(([key]) => extras.includes(key)).map(([key, label]) => (
                <Header key={key} label={label} sortKey={key} sort={sort} onSort={onSort} />
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((card) => {
              const shown = displayCompany(card);
              const website = cardLinkSet(card).website;
              return (
              <tr
                key={card.id}
                className={`cursor-pointer hover:bg-page ${highlightIds.includes(card.id) ? "outline outline-2 outline-accent" : ""}`}
                onClick={(event) => {
                  const target = event.target as HTMLElement;
                  if (target.closest("select, button, a, input")) return;
                  onOpen(card);
                }}
              >
                <td className="sticky left-0 z-10 border-b border-line bg-card px-3 py-2 ">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={picked.includes(card.id)}
                      aria-label={`Select ${shown.title}`}
                      onChange={() => togglePick(card.id)}
                    />
                    <span className="font-semibold">{shown.title}</span>
                    {card.stage === "Lead" ? (
                      <LeadScoreMark score={card.leadScore} verdict={card.leadVerdict} reasons={card.leadReasons} confidence={card.leadConfidence} />
                    ) : null}
                    {card.ruleFlag ? (
                      <span className="shrink-0 rounded-full bg-divider px-2 py-0.5 text-xs text-ink-muted" title={card.ruleFlag} aria-label={card.ruleFlag}>
                        Rule
                      </span>
                    ) : null}
                    {duplicateIds.has(card.id) ? (
                      <button
                        type="button"
                        className="cursor-pointer rounded-full bg-divider px-2 py-0.5 text-xs text-ink-muted"
                        onClick={() => onReviewDuplicate(card.id)}
                      >
                        Possible duplicate
                      </button>
                    ) : null}
                    {card.stage === "Lead" && !card.disqualifiedAt ? (
                      <LeadVerdict
                        pipeline={card.pipeline}
                        onGood={async (reasons, note) => {
                          await saveLeadVerdict({ recordId: card.id, verdict: "good", reasons, note, source: "manual" });
                        }}
                        onBad={async (reasons, note) => {
                          const saved = await saveLeadVerdict({ recordId: card.id, verdict: "bad", reasons, note, source: "manual" });
                          onDisqualified(card, saved.feedbackId);
                        }}
                      />
                    ) : null}
                    {card.disqualifiedAt ? (
                      <button
                        type="button"
                        className="cursor-pointer text-xs text-accent"
                        onClick={() => {
                          void restoreLead(card.id).then(() => onRestored(card));
                        }}
                      >
                        Restore
                      </button>
                    ) : null}
                    {website ? (
                      <a href={website.href} target="_blank" rel="noreferrer" aria-label={`${shown.title} website`} className="text-accent">
                        <LinkIcon />
                      </a>
                    ) : null}
                  </div>
                </td>
                {pipeline === "all" ? <td className="border-b border-line px-3 py-2 ">{labels[card.pipeline]}</td> : null}
                <td className="border-b border-line px-3 py-2 ">
                  <select
                    aria-label={`Move ${card.name}`}
                    value={card.stage}
                    className="rounded border border-line bg-transparent px-1 py-0.5 text-xs"
                    onChange={(event) => onStageChange(card, event.target.value)}
                  >
                    {stagesFor(card.pipeline).map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                    </select>
                    {card.pipeline === "job" && card.stage === "In progress" && card.step ? (
                      <span className="ml-2 text-xs text-ink-muted">{card.step}</span>
                    ) : null}
                    {card.pipeline === "job" && card.stage === "Offer" && card.step ? (
                      <span className="ml-2 text-xs text-ink-muted">{card.step}</span>
                    ) : null}
                    {card.pipeline === "job" && card.stage === "Discarded" && (card.closedReason || card.furthestStep) ? (
                      <span className="ml-2 text-xs text-ink-muted">{[card.closedReason, card.furthestStep].filter(Boolean).join(" · ")}</span>
                    ) : null}
                  </td>
                <td className="border-b border-line px-3 py-2 ">{card.matchRate ?? ""}</td>
                <td className="border-b border-line px-3 py-2 text-ink-muted">{card.companyFit ?? ""}</td>
                <td className="max-w-72 border-b border-line px-3 py-2 ">{card.description}</td>
                <td className="border-b border-line px-3 py-2 whitespace-nowrap ">{funding(card)}</td>
                <td className="border-b border-line px-3 py-2 whitespace-nowrap ">{card.fundingDate ? formatDisplayDate(new Date(card.fundingDate)) : ""}</td>
                <td className="border-b border-line px-3 py-2 ">{card.employees}</td>
                <td className="border-b border-line px-3 py-2 ">{card.pmCount}</td>
                <td className="border-b border-line px-3 py-2 ">
                  {card.openPmRoles != null && (card.openRolesUrl || card.careersUrl) ? (
                    <a href={card.openRolesUrl || card.careersUrl || undefined} target="_blank" rel="noopener noreferrer" className="text-accent">
                      {card.openPmRoles}
                    </a>
                  ) : (
                    card.openPmRoles
                  )}
                </td>
                <td className="max-w-64 border-b border-line px-3 py-2 ">
                  <div className="flex items-center gap-2">
                    <span className="block max-w-56 truncate">{card.pitch}</span>
                    {card.pitch ? (
                      <button
                        type="button"
                        className="shrink-0 rounded-full border border-line px-2 py-0.5 text-xs"
                        onClick={() => void navigator.clipboard.writeText(card.pitch ?? "")}
                      >
                        Copy
                      </button>
                    ) : null}
                  </div>
                </td>
                <td className="border-b border-line px-3 py-2 whitespace-nowrap ">
                  {card.lastTouchDate ? formatDisplayDate(new Date(card.lastTouchDate)) : ""}
                </td>
                <td
                  className={`border-b border-line px-3 py-2 whitespace-nowrap  ${card.nextStepDate && isOnOrBeforeToday(card.nextStepDate) ? "text-accent-warm" : ""}`}
                  title={card.nextStepDate && isOnOrBeforeToday(card.nextStepDate) ? `Next step date passed: ${formatDisplayDate(new Date(card.nextStepDate))}` : undefined}
                >
                  {card.nextStep}
                  {card.nextStep && card.nextStepDate ? " · " : ""}
                  {card.nextStepDate ? formatDisplayDate(new Date(card.nextStepDate)) : ""}
                </td>
                <td className="border-b border-line px-3 py-2 whitespace-nowrap ">{card.researchSource}</td>
                {extras.includes("role") ? <td className="border-b border-line px-3 py-2 ">{card.role}</td> : null}
                {extras.includes("origin") ? <td className="border-b border-line px-3 py-2 ">{card.origin}</td> : null}
                {extras.includes("jobPost") ? <td className="border-b border-line px-3 py-2 ">{card.jobPostUrl ? <a href={card.jobPostUrl} target="_blank" rel="noreferrer" className="text-accent">Post</a> : ""}</td> : null}
                {extras.includes("hiringManager") ? <td className="border-b border-line px-3 py-2 ">{card.hiringManager}</td> : null}
                {extras.includes("live") ? <td className="border-b border-line px-3 py-2 ">{card.liveOpportunity ? "Yes" : "No"}</td> : null}
                {extras.includes("hq") ? <td className="border-b border-line px-3 py-2 ">{card.hq}</td> : null}
                {extras.includes("investors") ? <td className="max-w-56 border-b border-line px-3 py-2 ">{card.investors}</td> : null}
                {extras.includes("linkedin") ? <td className="border-b border-line px-3 py-2 ">{card.companyLinkedin ? <a href={card.companyLinkedin} target="_blank" rel="noreferrer" className="text-accent">Profile</a> : ""}</td> : null}
                {extras.includes("contacts") ? <td className="border-b border-line px-3 py-2 ">{card.contactCount}</td> : null}
                {extras.includes("rounds") ? <td className="border-b border-line px-3 py-2 ">{card.roundCount}</td> : null}
                {extras.includes("tasks") ? <td className="border-b border-line px-3 py-2 ">{card.openTaskCount}</td> : null}
                {extras.includes("notes") ? <td className="max-w-64 truncate border-b border-line px-3 py-2 ">{card.notes}</td> : null}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Header({
  label,
  sortKey,
  sort,
  onSort,
  sticky = false,
}: {
  label: string;
  sortKey: SortKey;
  sort: { key: SortKey; dir: "asc" | "desc" } | null;
  onSort: (key: SortKey) => void;
  sticky?: boolean;
}) {
  const active = sort?.key === sortKey;
  const mark = active ? (sort.dir === "asc" ? "↑" : "↓") : "↕";
  return (
    <th
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={`border-b border-line px-3 py-2 font-medium whitespace-nowrap ${sticky ? "sticky left-0 z-20 bg-card" : ""}`}
    >
      <button type="button" className="inline-flex cursor-pointer items-center gap-1 text-left hover:text-accent" title={`Sort by ${label}`} onClick={() => onSort(sortKey)}>
        {label}
        <span aria-hidden="true" className={active ? "text-accent" : "text-ink-muted"}>
          {mark}
        </span>
      </button>
    </th>
  );
}

function LinkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M5 3H3.5A1.5 1.5 0 0 0 2 4.5v6A1.5 1.5 0 0 0 3.5 12h6A1.5 1.5 0 0 0 11 10.5V9" />
      <path d="M7 7 12 2" />
      <path d="M8 2h4v4" />
    </svg>
  );
}

function matchBandOf(card: BoardCard): string {
  if (card.matchRate == null) return "none";
  if (card.matchRate >= 70) return "70";
  if (card.matchRate >= 50) return "mid";
  return "low";
}

function funding(card: BoardCard): string {
  return [card.fundingRound, card.fundingAmount].filter(Boolean).join(" ");
}

function valueFor(card: BoardCard, key: SortKey, labels: Record<Pipeline, string>): string | number | null {
  switch (key) {
    case "company":
      return card.company || card.name;
    case "pipeline":
      return labels[card.pipeline];
    case "stage":
      return stageSort(card);
    case "match":
      return card.matchRate;
    case "fit":
      return card.companyFit;
    case "description":
      return card.description;
    case "funding":
      return magnitude(funding(card)) ?? (funding(card) || null);
    case "fundingDate":
      return card.fundingDate;
    case "employees":
      return magnitude(card.employees) ?? card.employees;
    case "pms":
      return magnitude(card.pmCount) ?? card.pmCount;
    case "pmRoles":
      return card.openPmRoles;
    case "pitch":
      return card.pitch;
    case "lastTouch":
      return card.lastTouchDate;
    case "nextStep":
      return card.nextStepDate ?? card.nextStep;
    case "source":
      return card.researchSource;
    case "role":
      return card.role;
    case "origin":
      return card.origin;
    case "jobPost":
      return card.jobPostUrl;
    case "hiringManager":
      return card.hiringManager;
    case "live":
      return card.liveOpportunity ? 1 : 0;
    case "hq":
      return card.hq;
    case "investors":
      return card.investors;
    case "linkedin":
      return card.companyLinkedin;
    case "contacts":
      return card.contactCount;
    case "rounds":
      return card.roundCount;
    case "tasks":
      return card.openTaskCount;
    case "notes":
      return card.notes;
    default:
      return null;
  }
}

function stageSort(card: BoardCard): string {
  const index = stagesFor(card.pipeline).indexOf(card.stage);
  return `${String(index < 0 ? 99 : index).padStart(2, "0")} ${card.stage}`;
}

function magnitude(value: string | null): number | null {
  if (!value) return null;
  const match = value.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*([kmb])?/i);
  if (!match?.[1]) return null;
  const amount = Number(match[1]);
  const unit = match[2]?.toLowerCase();
  if (unit === "k") return amount * 1_000;
  if (unit === "m") return amount * 1_000_000;
  if (unit === "b") return amount * 1_000_000_000;
  return amount;
}

function compareValues(left: string | number | null, right: string | number | null, dir: 1 | -1): number {
  const empty = (value: string | number | null) => value == null || value === "";
  if (empty(left) && empty(right)) return 0;
  if (empty(left)) return 1;
  if (empty(right)) return -1;
  const compared =
    typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
  return compared * dir;
}

function NextStepBulk({
  count,
  onApply,
}: {
  count: number;
  onApply: (nextStep: string, nextStepDate: string | null) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [nextStep, setNextStep] = useState("");
  const [nextStepDate, setNextStepDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(step: string, date: string | null) {
    setBusy(true);
    setError("");
    try {
      await onApply(step, date);
      setOpen(false);
      setNextStep("");
      setNextStepDate("");
    } catch (cause) {
      setError(errorText(cause, "Could not update the next step"));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="rounded-full border border-line px-3 py-1.5 text-sm" onClick={() => setOpen(true)}>
        Next step ({count})
      </button>
    );
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(nextStep, nextStepDate || null);
      }}
    >
      <input
        aria-label="Next step"
        value={nextStep}
        placeholder="Next step"
        className="h-8 rounded border border-line bg-card px-2 text-sm"
        onChange={(event) => setNextStep(event.target.value)}
      />
      <input
        aria-label="Next step date"
        type="date"
        value={nextStepDate}
        className="h-8 rounded border border-line bg-card px-2 text-sm"
        onChange={(event) => setNextStepDate(event.target.value)}
      />
      <button type="submit" className="h-8 rounded-full bg-accent px-3 text-sm text-on-accent disabled:opacity-50" disabled={busy}>
        Apply
      </button>
      <button
        type="button"
        className="h-8 rounded-full border border-line px-3 text-sm disabled:opacity-50"
        disabled={busy}
        onClick={() => void submit("", null)}
      >
        Clear
      </button>
      <button
        type="button"
        className="h-8 px-2 text-sm text-ink-muted"
        disabled={busy}
        onClick={() => {
          setOpen(false);
          setError("");
        }}
      >
        Cancel
      </button>
      {error ? <span className="text-xs text-accent-warm">{error}</span> : null}
    </form>
  );
}

function defaultSort(a: BoardCard, b: BoardCard): number {
  const due = Number(isDue(b)) - Number(isDue(a));
  if (due) return due;
  const match = (b.matchRate ?? -1) - (a.matchRate ?? -1);
  if (match) return match;
  if (a.fundingDate && b.fundingDate && a.fundingDate !== b.fundingDate) return a.fundingDate < b.fundingDate ? 1 : -1;
  if (a.fundingDate && !b.fundingDate) return -1;
  if (!a.fundingDate && b.fundingDate) return 1;
  return 0;
}
