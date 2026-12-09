"use client";

import { useState } from "react";
import { usePipelineLabels } from "@/components/PipelineProvider";
import { useRouter } from "next/navigation";
import type { JourneyExit, JourneySource, JourneyStage, JourneyTone, SourceTone } from "@/lib/journey";

const SOURCE_COLOR: Record<SourceTone, string> = {
  cold: "var(--source-cold)",
  recruiter: "var(--source-recruiter)",
  referral: "var(--source-referral)",
  outreach: "var(--source-outreach)",
};

const EXIT_COLOR: Record<JourneyTone, string> = {
  rejected: "var(--accent-warm)",
  ghosted: "var(--status-ghosted)",
  amber: "var(--accent-warm-dark)",
  open: "var(--accent)",
  declined: "var(--accent)",
};

type Hover = { label: string; names: string[] };

function verticalRibbon(x1: number, y1: number, w1: number, x2: number, y2: number, w2: number): string {
  const mid = y1 + (y2 - y1) * 0.55;
  return `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2} L ${x2 + w2} ${y2} C ${x2 + w2} ${mid}, ${x1 + w1} ${mid}, ${x1 + w1} ${y1} Z`;
}

function sideRibbon(x1: number, y1: number, x2: number, y2: number, band: number): string {
  const mid = x1 + (x2 - x1) * 0.55;
  return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2} L ${x2} ${y2 + band} C ${mid} ${y2 + band}, ${mid} ${y1 + band}, ${x1} ${y1 + band} Z`;
}

export function JourneyFlow({ sources, stages }: { sources: JourneySource[]; stages: JourneyStage[] }) {
  const labels = usePipelineLabels();
  const router = useRouter();
  const [hover, setHover] = useState<Hover | null>(null);
  const width = 860;
  const trunkX = 196;
  const trunkMax = 112;
  const exitX = 470;
  const exitW = 18;
  const top = 108;
  const rowHeights = stages.map((stage) => Math.max(68, 20 + stage.exits.length * 22));
  const height = top + rowHeights.reduce((sum, row) => sum + row, 0) + 16;
  const maxReached = Math.max(1, ...stages.map((stage) => stage.reached));
  const sourceTotal = sources.reduce((sum, source) => sum + source.count, 0) || 1;
  const sourceGap = 28;
  const trunkTopWidth = ((stages[0]?.reached ?? 0) / maxReached) * trunkMax || trunkMax;
  const headerWidths = sources.map((source) => Math.max(108, `${source.label} · ${source.count}`.length * 7));
  const placed = sources.map((source, index) => {
    const w = headerWidths[index] ?? 108;
    const x = trunkX + headerWidths.slice(0, index).reduce((sum, item) => sum + item + sourceGap, 0);
    const flow = Math.max(4, (source.count / sourceTotal) * trunkTopWidth);
    const land = trunkX + sources.slice(0, index).reduce((sum, item) => sum + Math.max(4, (item.count / sourceTotal) * trunkTopWidth), 0);
    return { ...source, x, w, flow, land };
  });

  function open(exit: JourneyExit) {
    const ids = exit.companies.map((company) => company.id).join(",");
    router.push(`/?pipeline=job&ids=${ids}`);
  }

  const rows = stages.map((stage, index) => {
    const y = top + rowHeights.slice(0, index).reduce((sum, row) => sum + row, 0);
    const rowH = rowHeights[index] ?? 68;
    const bandW = stage.reached === 0 ? 0 : Math.max(8, (stage.reached / maxReached) * trunkMax);
    const exitTotal = stage.exits.reduce((sum, exit) => sum + exit.companies.length, 0) || 1;
    const slices = stage.exits.map((exit) => Math.max(14, ((rowH - 16) * exit.companies.length) / exitTotal));
    const exits = stage.exits.map((exit, exitIndex) => {
      const slice = slices[exitIndex] ?? 14;
      const before = slices.slice(0, exitIndex).reduce((sum, item) => sum + item, 0);
      return {
        exit,
        top: y + 8 + before,
        band: slice,
        color: EXIT_COLOR[exit.tone],
        names: exit.companies.map((company) => company.name),
      };
    });
    return { stage, y, rowH, bandW, exits };
  });

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${labels.job} journey from source to offer`}
        className="h-auto w-full min-w-[860px]"
      >
        {placed.map((source) => (
          <g key={source.id}>
            <path
              d={verticalRibbon(source.x, 40, Math.min(source.w, source.flow), source.land, top, source.flow)}
              fill={SOURCE_COLOR[source.tone]}
              fillOpacity={0.45}
            />
            <rect x={source.x} y={24} width={source.w} height={14} rx={3} fill={SOURCE_COLOR[source.tone]} />
            <text x={source.x} y={16} fill="var(--text)" fontSize={12}>
              {source.label} · {source.count}
            </text>
          </g>
        ))}

        {rows.map((row) => (
          <g key={row.stage.id}>
            <text x={8} y={row.y + 22} fill="var(--text)" fontSize={12} fontWeight={700}>
              {row.stage.reached}
            </text>
            <text x={8} y={row.y + 40} fill="var(--text-muted)" fontSize={12}>
              {row.stage.label}
            </text>
            {row.bandW > 0 ? (
              <rect x={trunkX} y={row.y + 6} width={row.bandW} height={row.rowH - 12} fill="var(--journey-trunk)" />
            ) : null}
            <line
              x1={trunkX}
              x2={trunkX + row.bandW}
              y1={row.y + row.rowH - 6}
              y2={row.y + row.rowH - 6}
              stroke="var(--journey-stage)"
              strokeWidth={3}
            />
            {row.exits.map((item) => (
              <g
                key={item.exit.label}
                tabIndex={0}
                role="link"
                aria-label={`${item.exit.label}, ${item.exit.companies.length}. ${item.names.join(", ")}`}
                className="cursor-pointer"
                onMouseEnter={() => setHover({ label: `${item.exit.label} · ${item.exit.companies.length}`, names: item.names })}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover({ label: `${item.exit.label} · ${item.exit.companies.length}`, names: item.names })}
                onBlur={() => setHover(null)}
                onClick={() => open(item.exit)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    open(item.exit);
                  }
                }}
              >
                <path
                  d={sideRibbon(trunkX + row.bandW, item.top, exitX, item.top, item.band)}
                  fill={item.color}
                  fillOpacity={0.35}
                />
                <rect x={exitX} y={item.top} width={exitW} height={Math.max(8, item.band)} rx={2} fill={item.color} />
                <text x={exitX + exitW + 8} y={item.top + Math.max(8, item.band) / 2 + 4} fill="var(--text)" fontSize={12}>
                  {item.exit.label} · {item.exit.companies.length}
                </text>
                <title>{item.names.join(", ")}</title>
              </g>
            ))}
          </g>
        ))}
      </svg>
      {hover ? (
        <p className="mt-3 text-xs leading-5 text-ink-muted">
          <span className="font-semibold text-ink">{hover.label}.</span> {hover.names.join(", ")}
        </p>
      ) : (
        <p className="mt-3 text-xs text-ink-muted">Hover a band to see the companies. Click it to open them in the table.</p>
      )}
    </div>
  );
}
