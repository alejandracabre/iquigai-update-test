"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { undoLeadVerdict } from "@/app/actions/lead-quality";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { movePipeline, moveStage, undoPipelineMove } from "@/app/actions/records";
import { DISCARDED_STAGE, STAGES, stagesFor } from "@/lib/constants";
import { passesScoreFilter, sortBoard, sortLeadColumn, stageFromDropId, type BoardCard, type BoardPipeline, type BoardScoreFilter, type BoardSort } from "@/lib/board";
import { mcpUpdateLabel, type McpChangeNotice } from "@/lib/mcp-changes";
import { cardsUpdatedLabel, drawerBottomReserve, drawerPhoneNow, mergeNotice, pushToast, splitNotice, toastSpot, toastSpotClass, toastText, subscribeDrawerPhone, type BoardToast } from "@/lib/toast-rules";
import { Duplicates } from "@/components/Duplicates";
import { duplicateGroups, otherDuplicate } from "@/lib/duplicates";
import { displayCompany } from "@/lib/card-links";
import { defaultTemplate, type TemplateStep } from "@/lib/card-journey";
import { usePipelineLabels } from "@/components/PipelineProvider";
import { moveDestinationLabel, suggestPipelineMove, type PipelineUndo } from "@/lib/pipeline-move";
import { forwardStep } from "@/lib/steps";
import { AppHeader, MainNav } from "@/components/AppHeader";
import { BoardPointerSensor, BoardTouchSensor } from "@/components/board-sensors";
import { Card } from "@/components/Card";
import { ClosedReasonModal, type StagePrompt } from "@/components/ClosedReasonModal";
import { Column } from "@/components/Column";
import { NewCardModal } from "@/components/NewCardModal";
import { PhoneNav } from "@/components/PhoneNav";
import { QuickAddSheet } from "@/components/QuickAddSheet";
import { QuickUpdateSheet } from "@/components/QuickUpdateSheet";
import { DisqualifiedPanel } from "@/components/DisqualifiedPanel";
import { RecordDrawer } from "@/components/RecordDrawer";
import { TableView } from "@/components/TableView";
import { errorText } from "@/lib/error-text";

type PendingMove = {
  id: string;
  stage: string;
  kind: StagePrompt["kind"];
  previous: BoardCard[];
};

const COLLAPSE_KEY = "ale-crm-collapsed";
const collapseListeners = new Set<() => void>();
const emptyCollapsed: Record<string, string[]> = {};
let collapsedSnapshot: Record<string, string[]> = emptyCollapsed;
let collapsedLoaded = false;

function readCollapsed(): Record<string, string[]> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(COLLAPSE_KEY) ?? "{}") as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return emptyCollapsed;
    const next: Record<string, string[]> = {};
    for (const [pipeline, stages] of Object.entries(parsed)) {
      if (!Array.isArray(stages)) continue;
      next[pipeline] = stages.filter((stage): stage is string => stage === "Lead" || stage === "Discarded" || stage === "Lost");
    }
    return next;
  } catch {
    return emptyCollapsed;
  }
}

function subscribeCollapsed(callback: () => void) {
  collapseListeners.add(callback);
  if (!collapsedLoaded) {
    collapsedLoaded = true;
    const next = readCollapsed();
    if (next !== emptyCollapsed && Object.keys(next).length) {
      collapsedSnapshot = next;
      queueMicrotask(callback);
    }
  }
  return () => collapseListeners.delete(callback);
}

function toggleCollapsed(pipeline: string, stage: string) {
  const current = collapsedSnapshot[pipeline] ?? [];
  const stages = current.includes(stage) ? current.filter((item) => item !== stage) : [...current, stage];
  collapsedSnapshot = { ...collapsedSnapshot, [pipeline]: stages };
  window.localStorage.setItem(COLLAPSE_KEY, JSON.stringify(collapsedSnapshot));
  collapseListeners.forEach((callback) => callback());
}

function stamp(cards: BoardCard[]): string {
  return cards
    .map((card) => `${card.id}:${card.pipeline}:${card.stage}:${card.step ?? ""}:${card.furthestStep ?? ""}:${card.closedReason ?? ""}:${card.updatedAt}`)
    .join("|");
}

const SORT_KEY = "ale-crm-board-sort";

function readBoardSort(pipeline: string): BoardSort {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SORT_KEY) ?? "{}") as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "activity";
    const value = (parsed as Record<string, unknown>)[pipeline];
    if (value === "activity" || value === "match" || value === "fit" || value === "name") return value;
  } catch {
    return "activity";
  }
  return "activity";
}

function writeBoardSort(pipeline: string, mode: BoardSort) {
  let parsed: Record<string, string> = {};
  try {
    const stored = JSON.parse(window.localStorage.getItem(SORT_KEY) ?? "{}") as unknown;
    if (stored && typeof stored === "object" && !Array.isArray(stored)) parsed = stored as Record<string, string>;
  } catch {
    parsed = {};
  }
  parsed[pipeline] = mode;
  window.localStorage.setItem(SORT_KEY, JSON.stringify(parsed));
}

const VIEW_KEY = "ale-crm-view";
const viewListeners = new Set<() => void>();
let viewSnapshot: "kanban" | "table" = "kanban";
let viewLoaded = false;

function readView(): "kanban" | "table" {
  const stored = window.localStorage.getItem(VIEW_KEY);
  return stored === "table" ? "table" : "kanban";
}

function subscribeView(callback: () => void) {
  viewListeners.add(callback);
  if (!viewLoaded) {
    viewLoaded = true;
    const next = readView();
    if (next !== viewSnapshot) {
      viewSnapshot = next;
      queueMicrotask(callback);
    }
  }
  return () => viewListeners.delete(callback);
}

function subscribePhone(callback: () => void) {
  const query = window.matchMedia("(max-width: 767px)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function phoneNow() {
  return window.matchMedia("(max-width: 767px)").matches;
}

function chooseView(next: "kanban" | "table", persist = true) {
  if (persist) window.localStorage.setItem(VIEW_KEY, next);
  viewSnapshot = next;
  viewListeners.forEach((callback) => callback());
}

export function Board({
  pipeline,
  records,
  focusIds = [],
  startAdd = false,
  overdueIds = [],
  overdueWhy = {},
  overdueCount = 0,
  inboxCount = 0,
  templates,
  followUpDue = {},
  dismissedPairs = [],
  startDisqualified = false,
  startSearch = false,
  startOpenId = null,
}: {
  pipeline: BoardPipeline;
  records: BoardCard[];
  focusIds?: string[];
  startAdd?: boolean;
  overdueIds?: string[];
  overdueWhy?: Record<string, string>;
  overdueCount?: number;
  inboxCount?: number;
  templates?: { job: TemplateStep[]; fractional: TemplateStep[] };
  followUpDue?: Record<string, string>;
  dismissedPairs?: string[];
  startDisqualified?: boolean;
  startSearch?: boolean;
  startOpenId?: string | null;
}) {
  const router = useRouter();
  const labels = usePipelineLabels();
  const [cards, setCards] = useState(records);
  const [recordStamp, setRecordStamp] = useState(() => stamp(records));
  const [toasts, setToasts] = useState<BoardToast[]>([]);
  const [mcpToast, setMcpToast] = useState<McpChangeNotice | null>(null);
  const [highlighted, setHighlighted] = useState<string[]>([]);
  const changeCursor = useRef<string | null>(null);
  const changePrimed = useRef(false);
  const [verdictUndo, setVerdictUndo] = useState<{ feedbackId: string; recordId: string; name: string } | null>(null);
  const [undoToast, setUndoToast] = useState<{
    message: string;
    items: PipelineUndo[];
    previous: BoardCard[];
    moved: BoardCard[];
  } | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const collapsed = useSyncExternalStore(subscribeCollapsed, () => collapsedSnapshot, () => emptyCollapsed);
  const [creating, setCreating] = useState(false);
  const [quickAdd, setQuickAdd] = useState(startAdd);
  const [quickId, setQuickId] = useState<string | null>(null);
  const [columnIndex, setColumnIndex] = useState(0);
  const [boardSort, setBoardSort] = useState<BoardSort>("activity");
  const [scoreFilter, setScoreFilter] = useState<BoardScoreFilter>("all");
  const [dismissed, setDismissed] = useState(dismissedPairs);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    // A card named in the link opens after mount, so the window reads its
    // saved size in the browser and the server render stays the plain board.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (startOpenId) setOpenId(startOpenId);
  }, [startOpenId]);
  const [disqualifiedOpen, setDisqualifiedOpen] = useState(startDisqualified);
  const phone = useSyncExternalStore(subscribePhone, phoneNow, () => false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const view = useSyncExternalStore(subscribeView, () => viewSnapshot, () => "kanban" as const);
  const stages = useMemo(() => (pipeline === "all" ? [] : [...stagesFor(pipeline)]), [pipeline]);
  const focused = focusIds.length > 0;
  const shown = focused || pipeline === "all" ? "table" : view;
  const nextStamp = stamp(records);
  if (recordStamp !== nextStamp) {
    setRecordStamp(nextStamp);
    setCards(records);
  }

  const [sortFor, setSortFor] = useState(pipeline);
  if (pipeline !== sortFor) {
    setSortFor(pipeline);
    setBoardSort(readBoardSort(pipeline));
  }

  useEffect(() => {
    if (startSearch) chooseView("table", false);
  }, [startSearch]);

  useEffect(() => {
    if (!toasts.length) return;
    const timer = window.setTimeout(() => setToasts([]), 4000);
    return () => window.clearTimeout(timer);
  }, [toasts]);

  useEffect(() => {
    let stop = false;
    async function look() {
      const since = changeCursor.current;
      const url = since ? `/crm/api/board-changes?since=${encodeURIComponent(since)}` : "/crm/api/board-changes";
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok || stop) return;
        const notice = (await response.json()) as McpChangeNotice;
        if (stop) return;
        if (!changePrimed.current) {
          changePrimed.current = true;
          changeCursor.current = notice.changedAt ?? new Date().toISOString();
          return;
        }
        if (notice.count < 1) return;
        // A repeat folds into the toast already showing.
        setMcpToast((current) => (current?.changedAt === notice.changedAt && current.count === notice.count ? current : mergeNotice(current, notice)));
      } catch {
        return;
      }
    }
    const timer = window.setInterval(() => void look(), 20000);
    const onFocus = () => void look();
    const onVisible = () => {
      if (document.visibilityState === "visible") void look();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    void look();
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  function refreshBoard() {
    router.refresh();
  }

  function showMcpChanges() {
    const notice = mcpToast;
    setMcpToast(null);
    if (!notice) return;
    if (notice.changedAt) changeCursor.current = notice.changedAt;
    setHighlighted(notice.ids);
    router.refresh();
    window.setTimeout(() => setHighlighted([]), 4000);
  }

  useEffect(() => {
    if (!undoToast) return;
    const timer = window.setTimeout(() => setUndoToast(null), 10000);
    return () => window.clearTimeout(timer);
  }, [undoToast]);

  const sensors = useSensors(
    useSensor(BoardPointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(BoardTouchSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const disqualifiedCount = useMemo(
    () => cards.filter((card) => card.disqualifiedAt && (pipeline === "all" || card.pipeline === pipeline)).length,
    [cards, pipeline],
  );
  const groups = useMemo(() => duplicateGroups(cards, dismissed), [cards, dismissed]);
  const duplicateIds = useMemo(() => new Set(groups.flatMap((group) => group.members.map((member) => member.id))), [groups]);

  const grouped = useMemo(() => {
    const byStage = new Map<string, BoardCard[]>();
    for (const stage of stages) byStage.set(stage, []);
    for (const card of cards) {
      if (pipeline !== "all" && card.pipeline !== pipeline) continue;
      if (!passesScoreFilter(card, scoreFilter)) continue;
      if (card.disqualifiedAt) continue;
      const list = byStage.get(card.stage);
      if (list) list.push(card);
    }
    for (const [stage, list] of byStage) byStage.set(stage, stage === "Lead" ? sortLeadColumn(list) : sortBoard(list, boardSort));
    return byStage;
  }, [cards, pipeline, stages, boardSort, scoreFilter]);

  const activeCard = cards.find((card) => card.id === activeId) ?? null;
  const pendingCard = cards.find((card) => card.id === pendingMove?.id) ?? null;
  const openCard = cards.find((card) => card.id === openId) ?? null;
  const drawerPhone = useSyncExternalStore(subscribeDrawerPhone, drawerPhoneNow, () => false);
  const spot = toastSpot(Boolean(openCard), drawerPhone);
  // With a card open, its own changes refresh the window in place. Only other
  // cards are counted in the toast.
  const shownNotice = openCard ? splitNotice(mcpToast, openCard.id).others : mcpToast;
  const toastShowing = Boolean(shownNotice || toasts.length || undoToast || verdictUndo);
  const quickCard = cards.find((card) => card.id === quickId) ?? null;
  const visibleStages = phone && shown === "kanban" ? stages.slice(Math.min(columnIndex, Math.max(stages.length - 1, 0)), Math.min(columnIndex, Math.max(stages.length - 1, 0)) + 1) : stages;

  function previewMove(card: BoardCard, stage: string, step: string | null, closedReason: string | null): BoardCard {
    let nextStep = step;
    let furthestStep = card.furthestStep;
    if (card.pipeline === "job" && stage === "In progress") {
      nextStep = step ?? "Screening";
      furthestStep = forwardStep(furthestStep, nextStep);
    } else if (card.pipeline === "job" && stage === "Offer") {
      nextStep = step ?? "Offer received";
      furthestStep = forwardStep(furthestStep, "Offer received");
    } else if (card.pipeline === "job" && stage === "Applied") {
      nextStep = null;
      furthestStep = forwardStep(furthestStep, "Applied");
    } else if (card.pipeline === "job" && stage === "Lead") {
      nextStep = null;
    } else if (card.pipeline === "fractional" && stage === "In progress") {
      nextStep = step ?? "Intro call";
    } else if (card.pipeline === "fractional" && stage === "Closed") {
      nextStep = step;
    } else if (card.pipeline === "fractional") {
      nextStep = null;
    }
    return {
      ...card,
      stage,
      step: nextStep,
      furthestStep: card.pipeline === "job" ? furthestStep : card.furthestStep,
      closedReason: stage === DISCARDED_STAGE || stage === "Lost" ? closedReason : null,
    };
  }

  function promptKind(card: BoardCard, stage: string): StagePrompt["kind"] | null {
    if (card.pipeline === "job" && stage === "In progress") return "progress";
    if (card.pipeline === "job" && stage === "Offer") return "offer";
    if (card.pipeline === "job" && stage === DISCARDED_STAGE) return "discard";
    if (card.pipeline === "fractional" && stage === "In progress") return "fractional-progress";
    if (card.pipeline === "fractional" && stage === "Closed") return "fractional-closed";
    if (card.pipeline === "fractional" && stage === "Lost") return "fractional-lost";
    return null;
  }

  function showToast(message: string) {
    setToasts((current) => pushToast(current, message));
  }

  function applySavedCard(next: BoardCard) {
    const previous = cards.find((item) => item.id === next.id);
    // The open card says "Saved" next to its own Save button instead.
    if (previous && previous.stage !== next.stage && next.id !== openId) showToast(`Moved to ${next.stage}`);
    setCards(cards.map((item) => (item.id === next.id ? next : item)));
  }

  function requestMove(card: BoardCard, stage: string) {
    if (card.stage === stage || pendingMove) return;
    const kind = promptKind(card, stage);
    if (kind) {
      setPendingMove({ id: card.id, stage, kind, previous: cards });
      setCards(cards.map((item) => (item.id === card.id ? previewMove(item, stage, null, null) : item)));
      return;
    }
    void commitMove(card.id, stage, null, null, null, cards);
  }

  async function commitMove(
    id: string,
    stage: string,
    closedReason: string | null,
    step: string | null,
    note: string | null,
    previous: BoardCard[],
  ) {
    setCards(
      previous.map((item) =>
        item.id === id
          ? {
              ...previewMove(item, stage, step, closedReason),
              notes: note?.trim() && item.notes ? `${item.notes}\n${note.trim()}` : note?.trim() || item.notes,
            }
          : item,
      ),
    );
    try {
      await moveStage({ id, stage, closedReason, step, note });
      showToast(`Moved to ${stage}`);
    } catch (error) {
      setCards(previous);
      showToast(errorText(error, "Couldn't move that card."));
    }
  }

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    if (!event.over) return;
    const stage = stageFromDropId(String(event.over.id));
    const card = cards.find((item) => item.id === String(event.active.id));
    if (!stage || !card) return;
    requestMove(card, stage);
  }

  async function confirmMove(choice: StagePrompt) {
    if (!pendingMove) return;
    const { id, stage, previous } = pendingMove;
    setPendingMove(null);
    if (choice.kind === "discard" || choice.kind === "fractional-lost") {
      await commitMove(id, stage, choice.reason, null, choice.note, previous);
      return;
    }
    await commitMove(id, stage, null, choice.step, null, previous);
  }

  function cancelMove() {
    if (!pendingMove) return;
    setCards(pendingMove.previous);
    setPendingMove(null);
  }

  function rememberMove(nextCards: BoardCard[], items: PipelineUndo[]) {
    const byId = new Map(nextCards.map((card) => [card.id, card]));
    const previous = cards;
    const moved = cards.map((item) => byId.get(item.id) ?? item);
    setCards(moved);
    const destinations = new Set(nextCards.map((card) => card.pipeline));
    const where = destinations.size === 1 && nextCards[0] ? moveDestinationLabel(nextCards[0].pipeline, labels) : "the other pipeline";
    const count = nextCards.length;
    setUndoToast({
      message: count === 1 ? `Moved to ${where}` : `Moved ${count} cards to ${where}`,
      items,
      previous,
      moved,
    });
    setQuickId(null);
    // An open card stays open after a pipeline move and shows the new header.
  }

  async function moveCards(list: BoardCard[]) {
    const done: PipelineUndo[] = [];
    const nextCards: BoardCard[] = [];
    try {
      for (const card of list) {
        const suggested = suggestPipelineMove(card.pipeline, card.stage);
        const result = await movePipeline({ id: card.id, stage: suggested.stage, step: suggested.step });
        done.push({
          id: result.id,
          touchId: result.touchId,
          pipeline: result.pipeline,
          stage: result.stage,
          step: result.step,
          stageEnteredAt: result.stageEnteredAt,
        });
        nextCards.push({ ...card, pipeline: result.nextPipeline, stage: result.nextStage, step: result.nextStep });
      }
    } catch (error) {
      await Promise.all(done.map((item) => undoPipelineMove(item).catch(() => undefined)));
      showToast(errorText(error, "Couldn't move those cards."));
      return false;
    }
    rememberMove(nextCards, done);
    return true;
  }

  function onPipelineMoved(next: BoardCard, undo: PipelineUndo) {
    rememberMove([next], [undo]);
  }

  async function undoLastMove() {
    const current = undoToast;
    if (!current) return;
    setUndoToast(null);
    setCards(current.previous);
    try {
      for (const item of current.items) await undoPipelineMove(item);
    } catch (error) {
      setCards(current.moved);
      showToast(errorText(error, "Couldn't undo that move."));
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-4 px-4 pb-24 pt-4 md:pb-4">
      <AppHeader
        current={pipeline === "job" || pipeline === "fractional" || pipeline === "all" ? pipeline : "job"}
        inboxCount={inboxCount}
        extra={
          <button
            type="button"
            className="hidden cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover md:inline-flex"
            onClick={() => setCreating(true)}
          >
            New card
          </button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <MainNav current={pipeline === "job" || pipeline === "fractional" || pipeline === "all" ? pipeline : "job"} inboxCount={inboxCount} />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={disqualifiedOpen}
            className={`cursor-pointer rounded-full px-2.5 py-1 text-xs ${disqualifiedOpen ? "bg-accent text-on-accent" : "bg-divider text-ink-muted"}`}
            onClick={() => setDisqualifiedOpen(true)}
          >
            Disqualified ({disqualifiedCount})
          </button>
          {groups.length ? (
            <button type="button" className="cursor-pointer rounded-full bg-divider px-2.5 py-1 text-xs text-ink-muted" onClick={() => setDuplicatesOpen((open) => !open)}>
              {groups.length} possible duplicate{groups.length === 1 ? "" : "s"} →
            </button>
          ) : null}
          <div className="flex items-center gap-1">
          <div className="flex rounded-lg border border-line p-0.5 text-sm" role="group" aria-label="View">
            {(["kanban", "table"] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={shown === item}
                disabled={pipeline === "all" && item === "kanban"}
                className={`rounded-md px-3 py-1 capitalize disabled:opacity-40 ${shown === item ? "bg-accent text-on-accent" : "text-ink"}`}
                onClick={() => chooseView(item)}
              >
                {item === "kanban" ? "Kanban" : "Table"}
              </button>
            ))}
          </div>
          <SignalLegend />
          </div>
        </div>
      </div>

      {pipeline !== "all" && shown === "kanban" ? (
      <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2">
          Sort cards by
          <select
            aria-label="Sort cards by"
            className="rounded-lg border border-line bg-card px-2 py-1"
            value={boardSort}
            onChange={(event) => {
              const next = event.target.value as BoardSort;
              setBoardSort(next);
              writeBoardSort(pipeline, next);
            }}
          >
            <option value="activity">Last activity</option>
            <option value="match">Match rate</option>
            <option value="fit">Company fit</option>
            <option value="name">Name</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Match filter">
          {(
            [
              ["all", "All"],
              ["70", "70+"],
              ["50", "50+"],
              ["roles", "Has open roles"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={scoreFilter === value}
              className={`cursor-pointer rounded-full px-2.5 py-1 text-xs ${scoreFilter === value ? "bg-accent text-on-accent" : "border border-line"}`}
              onClick={() => setScoreFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <DndContext
        id="board-dnd"
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        {phone ? (
          <div className="flex items-center justify-between text-sm">
            <button
              type="button"
              className="cursor-pointer rounded px-2 py-1 text-ink-muted disabled:opacity-30"
              disabled={columnIndex <= 0}
              onClick={() => setColumnIndex((index) => Math.max(0, index - 1))}
            >
              Previous
            </button>
            <p>
              {visibleStages[0]} · {(grouped.get(visibleStages[0] ?? "") ?? []).length}
            </p>
            <button
              type="button"
              className="cursor-pointer rounded px-2 py-1 text-ink-muted disabled:opacity-30"
              disabled={columnIndex >= stages.length - 1}
              onClick={() => setColumnIndex((index) => Math.min(stages.length - 1, index + 1))}
            >
              Next
            </button>
          </div>
        ) : null}
        <div
          className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-2"
          onTouchStart={(event) => {
            if (!phone) return;
            const touch = event.changedTouches[0];
            if (!touch) return;
            swipe.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(event) => {
            if (!phone || !swipe.current) return;
            const touch = event.changedTouches[0];
            if (!touch) return;
            const dx = touch.clientX - swipe.current.x;
            const dy = touch.clientY - swipe.current.y;
            swipe.current = null;
            if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
            setColumnIndex((index) => Math.min(stages.length - 1, Math.max(0, index + (dx < 0 ? 1 : -1))));
          }}
        >
          {visibleStages.map((stage) => {
            const columnCards = grouped.get(stage) ?? [];
            return (
              <Column
                key={stage}
                stage={stage}
                count={columnCards.length}
                fill={phone}
                collapsed={!phone && (collapsed[pipeline] ?? []).includes(stage)}
                onToggle={!phone && (stage === "Lead" || stage === DISCARDED_STAGE || stage === "Lost") ? () => toggleCollapsed(pipeline, stage) : undefined}
              >
                {columnCards.map((card) => (
                  <Card
                    key={card.id}
                    card={card}
                    stages={STAGES[pipeline]}
                    onStageChange={requestMove}
                    onOpen={(item) => setOpenId(item.id)}
                    onQuick={(item) => setQuickId(item.id)}
                    overdue={overdueIds.includes(card.id)}
                    overdueWhy={overdueWhy[card.id] ?? null}
                    template={templates?.[card.pipeline]}
                    followUpDue={followUpDue[card.id] ?? null}
                    highlighted={highlighted.includes(card.id)}
                    possibleDuplicate={duplicateIds.has(card.id)}
                    onDuplicate={(item) => setReviewId(item.id)}
                    onDisqualified={(item, feedbackId) => {
                      setCards((current) => current.map((card) => (card.id === item.id ? { ...card, disqualifiedAt: new Date().toISOString() } : card)));
                      setVerdictUndo({ feedbackId, recordId: item.id, name: displayCompany(item).title });
                    }}
                    onRestored={(item) => setCards((current) => current.map((card) => (card.id === item.id ? { ...card, disqualifiedAt: null } : card)))}
                  />
                ))}
                {columnCards.length === 0 ? (
                  <p className="px-1 text-xs text-ink-muted">
                    Empty
                  </p>
                ) : null}
              </Column>
            );
          })}
        </div>
        <DragOverlay>
          {activeCard ? (
            <div className="w-72 rounded-lg border border-line bg-card p-3 text-sm shadow-paper">
              <p className="font-semibold">{displayCompany(activeCard).title}</p>
              {displayCompany(activeCard).subtitle ? <p>{displayCompany(activeCard).subtitle}</p> : null}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      </>
      ) : (
        <TableView
          records={focused ? cards.filter((card) => focusIds.includes(card.id)) : cards}
          pipeline={pipeline}
          initialHideInactive={!focused}
          focusSearch={startSearch}
          onStageChange={requestMove}
          onOpen={(card) => setOpenId(card.id)}
          onMovePipeline={moveCards}
          onPatch={(id, patch) => setCards((current) => current.map((card) => (card.id === id ? { ...card, ...patch } : card)))}
          onUpdated={(ids, patch) =>
            setCards((current) => current.map((card) => (ids.includes(card.id) ? { ...card, ...patch } : card)))
          }
          onRemove={(id) => {
            setCards((current) => current.filter((card) => card.id !== id));
            if (openId === id) setOpenId(null);
          }}
          duplicateIds={duplicateIds}
          duplicateCount={groups.length}
          onFindDuplicates={() => setDuplicatesOpen((open) => !open)}
          onReviewDuplicate={(id) => setReviewId(id)}
          onDisqualified={(item, feedbackId) => {
            setCards((current) => current.map((card) => (card.id === item.id ? { ...card, disqualifiedAt: new Date().toISOString() } : card)));
            setVerdictUndo({ feedbackId, recordId: item.id, name: displayCompany(item).title });
          }}
          onRestored={(item) => setCards((current) => current.map((card) => (card.id === item.id ? { ...card, disqualifiedAt: null } : card)))}
          highlightIds={highlighted}
        />
      )}
      <Duplicates
        records={cards}
        groups={groups}
        open={duplicatesOpen}
        reviewId={reviewId}
        onCloseReview={() => setReviewId(null)}
        onRemove={(id) => {
          setCards((current) => current.filter((card) => card.id !== id));
          if (openId === id) setOpenId(null);
        }}
        onDismissed={(key) => setDismissed((current) => (current.includes(key) ? current : [...current, key]))}
      />

      {pendingMove && pendingCard ? (
        <ClosedReasonModal
          name={pendingCard.company || pendingCard.name}
          kind={pendingMove.kind}
          onConfirm={confirmMove}
          onCancel={cancelMove}
        />
      ) : null}
      {creating ? (
        <NewCardModal pipeline={pipeline === "all" ? "job" : pipeline} onClose={() => setCreating(false)} />
      ) : null}
      {quickAdd ? (
        <QuickAddSheet pipeline={pipeline === "all" ? "job" : pipeline} onClose={() => setQuickAdd(false)} />
      ) : null}
      {quickCard ? (
        <QuickUpdateSheet
          card={quickCard}
          actions={(templates?.[quickCard.pipeline] ?? defaultTemplate(quickCard.pipeline)).map((step) => ({
            name: step.name,
            stage: step.stage,
            label: step.label,
            interview: step.interview,
          }))}
          onClose={() => setQuickId(null)}
          onSaved={applySavedCard}
          onMoved={onPipelineMoved}
        />
      ) : null}
      <PhoneNav active="board" onAdd={() => setQuickAdd(true)} overdueCount={overdueCount} inboxCount={inboxCount} />
      {disqualifiedOpen ? (
        <DisqualifiedPanel
          pipeline={pipeline}
          listenForEscape={!openCard}
          onClose={() => {
            setDisqualifiedOpen(false);
            const params = new URLSearchParams(window.location.search);
            if (!params.has("disqualified")) return;
            params.delete("disqualified");
            const query = params.toString();
            router.replace(query ? `/?${query}` : "/");
          }}
          onOpen={(id) => setOpenId(id)}
          onRestored={(id) => setCards((current) => current.map((card) => (card.id === id ? { ...card, disqualifiedAt: null } : card)))}
        />
      ) : null}
      {openCard ? (
        <RecordDrawer
          key={openCard.id}
          card={openCard}
          duplicateOf={duplicateLabel(groups, cards, openCard.id)}
          onMergeDuplicate={() => setReviewId(openCard.id)}
          onClose={() => setOpenId(null)}
          onSaved={applySavedCard}
          onMoved={onPipelineMoved}
          onStale={refreshBoard}
          bottomReserve={drawerBottomReserve(drawerPhone, toastShowing)}
          onRemove={(id) => {
            setCards((current) => current.filter((card) => card.id !== id));
            setOpenId(null);
          }}
          onOpenCard={(id, cardPipeline) => {
            if (cards.some((card) => card.id === id)) setOpenId(id);
            else router.push(`/?pipeline=${encodeURIComponent(cardPipeline)}&open=${encodeURIComponent(id)}`);
          }}
        />
      ) : null}
      {toastShowing ? (
        <div className={toastSpotClass(spot)}>
          {shownNotice ? (
            <div role="status" className={toastClass}>
              <span>{openCard ? cardsUpdatedLabel(shownNotice.count) : mcpUpdateLabel(shownNotice.name, shownNotice.count)}</span>
              <button type="button" className="cursor-pointer font-semibold underline" onClick={showMcpChanges}>
                Show
              </button>
            </div>
          ) : null}
          {toasts.map((item) => (
            <p key={item.message} role="status" className={toastClass}>
              {toastText(item)}
            </p>
          ))}
          {verdictUndo ? (
            <div role="status" className={toastClass}>
              <span>{verdictUndo.name} disqualified</span>
              <button
                type="button"
                className="cursor-pointer font-semibold underline"
                onClick={() => {
                  const current = verdictUndo;
                  setVerdictUndo(null);
                  void undoLeadVerdict(current.feedbackId).then(() => {
                    setCards((cardsNow) => cardsNow.map((card) => (card.id === current.recordId ? { ...card, disqualifiedAt: null } : card)));
                  });
                }}
              >
                Undo
              </button>
            </div>
          ) : null}
          {undoToast ? (
            <div role="status" className={toastClass}>
              <span>{undoToast.message}</span>
              <button type="button" className="cursor-pointer font-semibold underline" onClick={() => void undoLastMove()}>
                Undo
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const toastClass = "flex items-center gap-3 rounded-lg bg-accent px-4 py-2 text-sm text-on-accent shadow-paper";

function duplicateLabel(groups: ReturnType<typeof duplicateGroups>, cards: BoardCard[], id: string): { title: string; stage: string } | null {
  const other = otherDuplicate(groups, id);
  if (!other) return null;
  const card = cards.find((item) => item.id === other.id);
  return { title: card ? displayCompany(card).title : other.company || other.name, stage: other.stage };
}

function SignalLegend() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onPointer(event: PointerEvent) {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        aria-expanded={open}
        aria-label="Color legend"
        className="flex h-6 w-6 items-center justify-center rounded-full border border-line text-xs text-ink-muted"
        onClick={() => setOpen((current) => !current)}
      >
        ?
      </button>
      {open ? (
        <div role="dialog" aria-label="Color legend" className="absolute right-0 z-30 mt-1 w-72 rounded-lg border border-line bg-card p-3 text-xs shadow-paper">
          <LegendRow swatch={<span className="inline-block h-3 w-1 rounded-sm" style={{ background: "#C4841D" }} />}>
            Amber edge means a follow-up is overdue.
          </LegendRow>
          <LegendRow swatch={<span className="font-medium text-accent-warm">Step</span>}>
            Terracotta next step means the date has passed.
          </LegendRow>
          <LegendRow swatch={<span className="font-medium text-accent-warm">14d</span>}>
            Terracotta days means 14 or more days since the last event.
          </LegendRow>
          <LegendRow swatch={<span className="rounded-full border border-ink bg-card px-1 font-semibold">Lead 10</span>}>
            Lead score sits by the company name.
          </LegendRow>
          <LegendRow swatch={<span className="rounded bg-divider px-1 font-semibold text-ink-muted">[10]</span>}>
            Match score sits by the job post, in brackets.
          </LegendRow>
          <LegendRow swatch={<span className="rounded-full border border-line px-1 text-ink-muted">Low</span>}>
            Low confidence means fewer than 10 disqualified examples.
          </LegendRow>
        </div>
      ) : null}
    </div>
  );
}

function LegendRow({ swatch, children }: { swatch: ReactNode; children: string }) {
  return (
    <p className="mt-2 flex items-center gap-2 first:mt-0">
      <span className="flex w-8 shrink-0 justify-center">{swatch}</span>
      <span>{children}</span>
    </p>
  );
}
