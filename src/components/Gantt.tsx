"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDisplayDate } from "@/lib/dates";
import type { GanttBar, GanttCap, GanttTone } from "@/lib/metrics";
import { timelineBounds, timelineMonths, timelineWeeks } from "@/lib/timeline";

const TONE: Record<GanttTone, { color: string; opacity: number }> = {
  applied: { color: "#2C5882", opacity: 0.35 },
  interview: { color: "#2C5882", opacity: 0.7 },
  offer: { color: "#2C5882", opacity: 1 },
};

const CAP: Record<GanttCap, string> = {
  rejected: "#B0552F",
  ghost: "#8A7A68",
  withdrew: "#C9A27A",
};

const LEGEND = [
  { label: "Applied / Contacted", color: "#2C5882", opacity: 0.35 },
  { label: "Interview / In progress", color: "#2C5882", opacity: 0.7 },
  { label: "Offer / Closed", color: "#2C5882", opacity: 1 },
  { label: "Rejected / Lost", color: "#B0552F", opacity: 1 },
  { label: "Ghosted / No response", color: "#8A7A68", opacity: 1 },
  { label: "Withdrew", color: "#C9A27A", opacity: 1 },
];

export function Gantt({ bars, today, onOpen }: { bars: GanttBar[]; today: string; onOpen: (id: string) => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [filter, setFilter] = useState<"all" | "open" | "closed">("all");
  const [showClosed, setShowClosed] = useState(false);
  const [onlyUndated, setOnlyUndated] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const compact = width < 520;
  const nameWidth = compact ? 110 : 180;
  const labelWidth = compact ? 96 : 148;

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const measure = () => setWidth(Math.max(280, Math.round(node.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const openBars = useMemo(() => bars.filter((bar) => bar.open).sort(byRecent), [bars]);
  const closedBars = useMemo(() => bars.filter((bar) => !bar.open).sort(byRecent), [bars]);
  const undated = bars.filter((bar) => bar.undated).length;
  const pool = filter === "closed" ? closedBars : filter === "open" ? openBars : showClosed ? [...openBars, ...closedBars] : openBars;
  const shown = onlyUndated ? (filter === "all" ? [...bars].sort(byRecent) : pool).filter((bar) => bar.undated) : pool;
  const bounds = timelineBounds(
    bars.filter((bar) => !bar.undated).map((bar) => bar.start),
    today,
  );
  const scale = Math.max(80, width - nameWidth - labelWidth);
  const months = spacedMonths(timelineMonths(new Date(bounds.start), new Date(bounds.end)), bounds, scale, compact ? 34 : 28);
  const weeks = compact ? [] : timelineWeeks(new Date(bounds.start), new Date(bounds.end));

  function xFor(iso: string): number {
    const ratio = (new Date(iso).getTime() - bounds.start) / (bounds.end - bounds.start);
    return Math.min(scale, Math.max(0, ratio * scale));
  }

  function barBox(bar: GanttBar): { left: number; width: number } {
    const left = xFor(bar.start);
    const raw = Math.max(8, xFor(bar.end) - left);
    const clamped = Math.min(left, Math.max(0, scale - raw));
    return { left: clamped, width: Math.min(raw, scale - clamped) };
  }

  return (
    <div ref={frame} className="w-full">
      <div className="mb-3 flex gap-2" role="group" aria-label="Timeline filter">
        {(["all", "open", "closed"] as const).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={filter === item}
            className={`rounded-lg px-3 py-1 text-sm ${filter === item ? "bg-accent text-on-accent" : "border border-line text-ink"}`}
            onClick={() => setFilter(item)}
          >
            {item === "all" ? "All" : item === "open" ? "Open" : "Closed"}
          </button>
        ))}
      </div>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted" aria-label="Timeline legend">
        {LEGEND.map((item) => (
          <li key={item.label} className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 rounded-sm" style={{ background: item.color, opacity: item.opacity }} />
            {item.label}
          </li>
        ))}
      </ul>
      {shown.length === 0 ? (
        <p className="text-sm text-ink-muted">No records in this view.</p>
      ) : (
        <div>
          <div className="sticky top-0 z-10 bg-card" style={{ display: "grid", gridTemplateColumns: `${nameWidth}px 1fr ${labelWidth}px` }}>
            <span />
            <svg viewBox={`0 0 ${scale} 28`} className="h-7 w-full" role="img" aria-label="Months">
              {weeks.map((time) => (
                <line key={time} x1={xFor(new Date(time).toISOString())} x2={xFor(new Date(time).toISOString())} y1={16} y2={28} stroke="var(--chart-grid)" />
              ))}
              {months.map((month) => (
                <text key={`${month.label}-${month.time}`} x={Math.max(0, xFor(new Date(month.time).toISOString()))} y={12} fill="var(--text-muted)" fontSize={12}>
                  {month.label}
                </text>
              ))}
              <line x1={xFor(today)} x2={xFor(today)} y1={16} y2={28} stroke="var(--accent)" strokeDasharray="3 3" />
              {compact ? null : (
                <text x={Math.max(0, Math.min(scale - 40, xFor(today) - 36))} y={24} fill="var(--text-muted)" fontSize={11}>
                  Today
                </text>
              )}
            </svg>
            <span />
          </div>
          <div>
            {shown.map((bar) => {
              const box = barBox(bar);
              return (
                <button
                  key={bar.id}
                  type="button"
                  className="grid w-full items-center text-left hover:bg-page"
                  style={{ gridTemplateColumns: `${nameWidth}px 1fr ${labelWidth}px`, height: 28 }}
                  onClick={() => onOpen(bar.id)}
                >
                  <span className="truncate pr-2 text-sm text-ink" title={bar.name}>
                    {bar.name}
                  </span>
                  <span className="relative block h-7">
                    <svg viewBox={`0 0 ${scale} 28`} className="h-7 w-full">
                      {weeks.map((time) => (
                        <line key={time} x1={xFor(new Date(time).toISOString())} x2={xFor(new Date(time).toISOString())} y1={0} y2={28} stroke="var(--chart-grid)" />
                      ))}
                      <line x1={xFor(today)} x2={xFor(today)} y1={0} y2={28} stroke="var(--accent)" strokeDasharray="3 3" />
                      {bar.undated ? (
                        <circle cx={xFor(today)} cy={14} r={4} fill="#8A7A68" />
                      ) : (
                        bar.segments.map((segment) => {
                          const tone = TONE[segment.tone];
                          const piece = pieceBox(bar, segment.from, segment.to, box);
                          return <rect key={`${segment.from}-${segment.to}`} x={piece.left} y={9} width={piece.width} height={10} fill={tone.color} opacity={tone.opacity} />;
                        })
                      )}
                      {bar.cap ? <rect x={box.left + box.width - 6} y={9} width={6} height={10} fill={CAP[bar.cap]} /> : null}
                      {bar.dots.map((dot) => (
                        <circle
                          key={`${dot.date}-${dot.label}`}
                          cx={bar.undated ? xFor(today) : pieceBox(bar, dot.date, dot.date, box).left}
                          cy={14}
                          r={2.5}
                          fill="var(--text)"
                          onMouseEnter={() => setHover(`${formatDisplayDate(new Date(dot.date))} · ${dot.label}`)}
                          onMouseLeave={() => setHover(null)}
                        >
                          <title>{`${formatDisplayDate(new Date(dot.date))} · ${dot.label}`}</title>
                        </circle>
                      ))}
                    </svg>
                  </span>
                  <span className="truncate pl-2 text-xs text-ink-muted" title={bar.status}>
                    {bar.status}
                  </span>
                </button>
              );
            })}
          </div>
          {filter === "all" && closedBars.length > 0 ? (
            <button type="button" className="mt-2 text-sm text-accent hover:underline" onClick={() => setShowClosed((open) => !open)}>
              {showClosed ? "Hide closed" : `Show ${closedBars.length} closed`}
            </button>
          ) : null}
        </div>
      )}
      {undated > 0 ? (
        <button
          type="button"
          className={`mt-2 block text-left text-xs ${onlyUndated ? "text-accent" : "text-ink-muted"} hover:underline`}
          aria-pressed={onlyUndated}
          onClick={() => setOnlyUndated((open) => !open)}
        >
          {undated === 1 ? "1 record has no dated history" : `${undated} records have no dated history`}
        </button>
      ) : null}
      <p className="mt-2 text-xs text-ink-muted">{hover ?? "Time runs left to right. Click a company to open it."}</p>
    </div>
  );
}

function spacedMonths(
  months: { label: string; time: number }[],
  bounds: { start: number; end: number },
  scale: number,
  gap: number,
): { label: string; time: number }[] {
  const kept: { label: string; time: number }[] = [];
  let last = -gap;
  for (const month of months) {
    const raw = ((month.time - bounds.start) / (bounds.end - bounds.start)) * scale;
    if (raw < -8) continue;
    const x = Math.max(0, raw);
    if (kept.length && x - last < gap) continue;
    kept.push(month);
    last = x;
  }
  return kept;
}

function pieceBox(bar: GanttBar, from: string, to: string, box: { left: number; width: number }): { left: number; width: number } {
  const start = new Date(bar.start).getTime();
  const end = Math.max(new Date(bar.end).getTime(), start + 1);
  const left = box.left + ((new Date(from).getTime() - start) / (end - start)) * box.width;
  const width = Math.max(bar.start === bar.end ? box.width : 1, ((new Date(to).getTime() - new Date(from).getTime()) / (end - start)) * box.width);
  return { left, width: Math.min(width, box.left + box.width - left) };
}

function byRecent(left: GanttBar, right: GanttBar): number {
  if (left.undated !== right.undated) return left.undated ? 1 : -1;
  return new Date(right.activity).getTime() - new Date(left.activity).getTime();
}
