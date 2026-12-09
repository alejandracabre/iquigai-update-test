"use client";

import { useDraggable } from "@dnd-kit/core";
import { BoardRunMatch } from "@/components/BoardRunMatch";
import { CardLinks } from "@/components/CardLinks";
import { LeadScoreMark } from "@/components/LeadScoreMark";
import { restoreLead, saveLeadVerdict } from "@/app/actions/lead-quality";
import { LeadVerdict } from "@/components/LeadVerdict";
import { boardLines, defaultTemplate, type TemplateStep } from "@/lib/card-journey";
import { displayCompany } from "@/lib/card-links";
import { isInactiveRecord, isInactiveStage } from "@/lib/constants";
import { pillClass } from "@/lib/status";
import { daysSince, formatDisplayDate } from "@/lib/dates";
import type { BoardCard } from "@/lib/board";

const REMOTE_LABELS: Record<string, string> = {
  yes: "Remote",
  hybrid: "Hybrid",
  onsite: "Onsite",
};

export function Card({
  card,
  stages,
  onStageChange,
  onOpen,
  onQuick,
  overdue = false,
  overdueWhy = null,
  template,
  followUpDue = null,
  possibleDuplicate = false,
  onDuplicate,
  onDisqualified,
  onRestored,
  highlighted = false,
}: {
  card: BoardCard;
  stages: readonly string[];
  onStageChange: (card: BoardCard, stage: string) => void;
  onOpen: (card: BoardCard) => void;
  onQuick?: (card: BoardCard) => void;
  overdue?: boolean;
  overdueWhy?: string | null;
  template?: TemplateStep[];
  followUpDue?: string | null;
  possibleDuplicate?: boolean;
  onDuplicate?: (card: BoardCard) => void;
  onDisqualified?: (card: BoardCard, feedbackId: string) => void;
  onRestored?: (card: BoardCard) => void;
  highlighted?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: card.id,
  });
  const quiet = isInactiveRecord(card.stage, card.step);
  const shown = displayCompany(card);
  const lines = boardLines(
    {
      pipeline: card.pipeline,
      stage: card.stage,
      step: card.step,
      furthestStep: card.furthestStep,
      closedReason: card.closedReason,
      nextStep: card.nextStep,
      nextStepDate: card.nextStepDate ? new Date(card.nextStepDate) : null,
      lastTouchDate: card.lastTouchDate ? new Date(card.lastTouchDate) : null,
      lastTouch: card.lastTouch ? { ...card.lastTouch, date: new Date(card.lastTouch.date) } : null,
      followUpDue: followUpDue ? new Date(followUpDue) : null,
      followUpOverdue: overdue,
    },
    template ?? defaultTemplate(card.pipeline),
  );
  const touchIso = lines.ageFrom?.toISOString() ?? card.lastTouchDate ?? card.firstContactDate;
  const age = !quiet && touchIso ? daysSince(touchIso) : null;
  const overdueTip = overdue ? `Follow-up overdue: ${card.stage}${overdueWhy ? `, ${overdueWhy}` : ""}` : null;
  const ageTip = age !== null && age >= 14 ? `${age} days since last event` : null;
  const style = {
    ...(transform ? { transform: `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)` } : {}),
    ...(overdue ? { borderLeft: "3px solid #C4841D" } : {}),
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`group relative rounded-lg border border-line bg-card p-3 text-sm shadow-paper ${
        isDragging ? "opacity-40" : ""
      } ${isInactiveStage(card.stage) ? "opacity-80" : ""} ${highlighted ? "outline outline-2 outline-accent" : ""} min-w-0 max-w-full`}
      {...listeners}
      {...attributes}
      role="group"
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest("select, button, a")) return;
        onOpen(card);
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <h3 className="min-w-0 truncate font-semibold leading-5">{shown.title}</h3>
          {possibleDuplicate ? (
            <button
              type="button"
              className="cursor-pointer rounded-full bg-divider px-2 py-0.5 text-xs text-ink-muted"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onDuplicate?.(card);
              }}
            >
              Possible duplicate
            </button>
          ) : null}
          {card.stage === "Lead" ? (
            <LeadScoreMark score={card.leadScore} verdict={card.leadVerdict} reasons={card.leadReasons} confidence={card.leadConfidence} />
          ) : null}
        </div>
        <select
          aria-label={`Move ${card.name}`}
          value={card.stage}
          className="max-w-28 shrink-0 rounded border border-line bg-card px-1 py-0.5 text-xs md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onChange={(event) => onStageChange(card, event.target.value)}
        >
          {stages.map((stage) => (
            <option key={stage} value={stage}>
              {stage}
            </option>
          ))}
        </select>
      </div>
      {shown.subtitle ? <p className="mt-1 text-ink-muted">{shown.subtitle}</p> : null}
      {card.role ? <p className="text-ink-muted">{card.role}</p> : null}
      <CardLinks card={card} score={card.matchBadge} />
      {overdueTip ? <span className="absolute inset-y-0 left-0 w-1.5" title={overdueTip} aria-label={overdueTip} /> : null}
      <div className="mt-2 flex flex-wrap gap-1">
        {card.remote && REMOTE_LABELS[card.remote] ? (
          <span className="rounded-full bg-divider px-2 py-0.5 text-xs text-ink-muted">
            {REMOTE_LABELS[card.remote]}
          </span>
        ) : null}
        {card.comp ? (
          <span className="rounded-full bg-divider px-2 py-0.5 text-xs text-ink-muted">{card.comp}</span>
        ) : null}
        {card.ruleFlag ? (
          <span className="shrink-0 rounded-full bg-divider px-2 py-0.5 text-xs text-ink-muted" title={card.ruleFlag} aria-label={card.ruleFlag}>
            Rule
          </span>
        ) : null}
        {card.openPmRoles != null && card.openPmRoles > 0 ? (
          <RoleChip count={card.openPmRoles} href={card.openRolesUrl || card.careersUrl} />
        ) : null}
        <StepPill card={card} />
      </div>
      {card.stage === "Discarded" && card.notes ? (
        <p className="mt-2 text-xs text-ink-muted">{card.notes.split("\n")[0]}</p>
      ) : null}
      {card.stage === "Lead" && !card.disqualifiedAt ? (
        <div className="mt-3">
          <LeadVerdict
            pipeline={card.pipeline}
            onGood={async (reasons, note) => {
              await saveLeadVerdict({ recordId: card.id, verdict: "good", reasons, note, source: "manual" });
            }}
            onBad={async (reasons, note) => {
              const saved = await saveLeadVerdict({ recordId: card.id, verdict: "bad", reasons, note, source: "manual" });
              onDisqualified?.(card, saved.feedbackId);
            }}
          />
        </div>
      ) : null}
      {card.disqualifiedAt ? (
        <button
          type="button"
          className="mt-3 cursor-pointer text-xs text-accent"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            void restoreLead(card.id).then(() => onRestored?.(card));
          }}
        >
          Restore
        </button>
      ) : null}
      <div className="mt-3 flex items-end justify-between gap-2 text-xs">
        <div className="min-w-0">
          {lines.last ? (
            <p className="truncate text-ink-muted" title={`${lines.last.icon} ${lines.last.text}`}>
              {lines.last.icon} {lines.last.text}
              {lines.last.at ? ` · ${formatDisplayDate(lines.last.at)}` : ""}
            </p>
          ) : null}
          {lines.next ? (
            <p
              className={`truncate ${lines.next.tone === "plan" ? "text-accent" : lines.next.tone === "overdue" ? "text-accent-warm" : "text-[#C4841D]"}`}
              title={`${lines.next.icon} ${lines.next.text}`}
            >
              {lines.next.icon} {lines.next.text}
              {lines.next.at ? ` · ${formatDisplayDate(lines.next.at)}` : ""}
            </p>
          ) : null}
        </div>
        <span className="flex items-center gap-2">
          {card.pipeline === "job" && card.hasJobText && card.matchRate == null && !quiet ? <BoardRunMatch id={card.id} name={shown.title} /> : null}
          {onQuick ? (
            <button
              type="button"
              className="cursor-pointer rounded px-1 font-medium text-accent"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onQuick(card);
              }}
            >
              Update
            </button>
          ) : null}
          {age !== null ? (
            <span className={age >= 14 ? "font-medium text-accent-warm" : "text-ink-muted"} title={ageTip ?? undefined}>
              {age}d
            </span>
          ) : null}
        </span>
      </div>
    </article>
  );
}

function RoleChip({ count, href }: { count: number; href: string | null }) {
  const label = `${count} PM ${count === 1 ? "role" : "roles"}`;
  const className = "rounded-full bg-divider px-2 py-0.5 text-xs text-accent";
  if (!href) return <span className={className}>{label}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} onPointerDown={(event) => event.stopPropagation()}>
      {label}
    </a>
  );
}

function StepPill({ card }: { card: BoardCard }) {
  const tone = pillClass(card.stage, card.step, card.closedReason);
  if (!tone) return null;
  const label =
    card.stage === "Discarded"
      ? [card.closedReason, card.furthestStep].filter(Boolean).join(" · ")
      : card.stage === "Lost"
        ? card.closedReason
        : card.step;
  if (!label) return null;
  return <span className={`rounded-full px-2 py-0.5 text-xs ${tone}`}>{label}</span>;
}
