import type { JourneyCompany, JourneyModel } from "@/lib/metrics";

export type JourneyBand = {
  d: string;
  color: string;
  opacity: number;
  companies: JourneyCompany[];
  title: string;
};

export type JourneyBar = {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  companies: JourneyCompany[];
  title: string;
};

export type JourneyLabel = {
  x: number;
  y: number;
  lines: string[];
  size: number;
  weight: number;
};

export type JourneyLayout = {
  width: number;
  height: number;
  bands: JourneyBand[];
  bars: JourneyBar[];
  labels: JourneyLabel[];
};

const EXIT_COLOR: Record<string, string> = {
  rejected: "#B0552F",
  ghost: "#8A7A68",
  active: "#2C5882",
  withdrew: "#C9A27A",
  other: "#5A5048",
};

function bandPath(x0: number, y0: number, w0: number, x1: number, y1: number, w1: number): string {
  const mid = (y0 + y1) / 2;
  return `M ${x0} ${y0} C ${x0} ${mid}, ${x1} ${mid}, ${x1} ${y1} L ${x1 + w1} ${y1} C ${x1 + w1} ${mid}, ${x0 + w0} ${mid}, ${x0 + w0} ${y0} Z`;
}

function rectPath(x: number, y: number, width: number, height: number): string {
  return `M ${x} ${y} H ${x + width} V ${y + height} H ${x} Z`;
}

function textWidth(text: string, size: number): number {
  return text.length * size * 0.56;
}

function wrapLabel(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const after = text.indexOf(" after ");
  if (after > 0) return [text.slice(0, after + " after".length), text.slice(after + " after ".length)];
  const words = text.split(" ");
  let line1 = words[0] ?? text;
  for (const word of words.slice(1)) {
    const next = `${line1} ${word}`;
    if (next.length > max) break;
    line1 = next;
  }
  const line2 = text.slice(line1.length).trim();
  return line2 ? [line1, line2] : [text];
}

function widthFor(count: number, scale: number): number {
  if (count <= 0) return 0;
  return Math.max(count === 1 ? 3 : 4, count * scale);
}

export function layoutJourney(model: JourneyModel, width: number): JourneyLayout {
  const compact = width < 520;
  const left = compact ? 86 : 132;
  const maxCount = Math.max(1, ...model.rows.map((row) => row.count), ...model.sources.map((source) => source.companies.length));
  const trunkMax = Math.min(compact ? 78 : 220, Math.max(56, width * 0.24));
  const scale = trunkMax / maxCount;
  const trunkX = left;
  const labelSize = 13;
  const longestExit = Math.max(
    80,
    ...model.rows.flatMap((row) => row.exits.map((exit) => textWidth(`${exit.label} · ${exit.companies.length}`, labelSize))),
  );
  const widestExit = Math.max(8, ...model.rows.flatMap((row) => row.exits.map((exit) => widthFor(exit.companies.length, scale))));
  const exitX = Math.max(trunkX + trunkMax + (compact ? 28 : 64), Math.min(trunkX + trunkMax + 120, width - widestExit - Math.min(longestExit, compact ? 150 : 280) - 16));
  const bands: JourneyBand[] = [];
  const bars: JourneyBar[] = [];
  const labels: JourneyLabel[] = [];

  const sources = model.sources.filter((source) => source.companies.length > 0);
  const sourceRows = compact && sources.length > 1 ? [sources.slice(0, 1), sources.slice(1)] : [sources];
  let y = sources.length ? 28 : 16;
  const placed: { x: number; bottom: number; width: number; color: string; companies: JourneyCompany[]; label: string }[] = [];

  for (const group of sourceRows) {
    const spans = group.map((source) => {
      const title = `${source.label} · ${source.companies.length}`;
      return Math.max(widthFor(source.companies.length, scale), textWidth(title, 13) + 8);
    });
    const used = spans.reduce((sum, span) => sum + span, 0);
    const gaps = Math.max(group.length - 1, 1);
    const gap = Math.max(18, (width - left - 16 - used) / gaps);
    let x = left;
    const barY = y + 6;
    group.forEach((source, index) => {
      const title = `${source.label} · ${source.companies.length}`;
      const barWidth = widthFor(source.companies.length, scale);
      const labelW = textWidth(title, 13);
      const labelX = Math.max(8, Math.min(x, width - labelW - 8));
      labels.push({ x: labelX, y: y - 4, lines: [title], size: 13, weight: 700 });
      bars.push({ x, y: barY, width: barWidth, height: 8, color: source.color, companies: source.companies, title });
      placed.push({ x, bottom: barY + 8, width: barWidth, color: source.color, companies: source.companies, label: source.label });
      x += (spans[index] ?? barWidth) + gap;
    });
    y = barY + 28;
  }

  if (sources.length) y += compact ? 18 : 36;
  const trunkTop = y;
  const first = model.rows[0];
  if (first && placed.length) {
    const trunkWidth = widthFor(first.count, scale);
    const total = placed.reduce((sum, source) => sum + source.companies.length, 0);
    let slice = trunkX;
    for (const source of placed) {
      const sliceWidth = total ? (source.companies.length / total) * trunkWidth : trunkWidth;
      bands.push({
        d: bandPath(source.x, source.bottom, source.width, slice, trunkTop, Math.max(sliceWidth, 2)),
        color: source.color,
        opacity: 0.35,
        companies: source.companies,
        title: `${source.label} · ${source.companies.length}`,
      });
      slice += sliceWidth;
    }
  }

  const rows = model.rows.map((row) => ({
    row,
    exits: [...row.exits].sort((a, b) => b.companies.length - a.companies.length),
  }));
  let cursor = trunkTop;
  const tops: number[] = [];
  for (const entry of rows) {
    tops.push(cursor);
    const pitches = entry.exits.map((exit) => {
      const lines = wrapLabel(`${exit.label} · ${exit.companies.length}`, compact ? 22 : 42);
      return lines.length * 16 + 28;
    });
    const body = pitches.reduce((sum, pitch) => sum + pitch, 0);
    cursor += Math.max(compact ? 72 : 84, body + 36);
  }

  rows.forEach((entry, index) => {
    const { row } = entry;
    const barY = tops[index] ?? cursor;
    const nextY = tops[index + 1];
    const barWidth = widthFor(row.count, scale);
    const onwardWidth = widthFor(row.onward, scale);
    if (nextY !== undefined && onwardWidth > 0) {
      const next = rows[index + 1]?.row;
      bands.push({
        d: rectPath(trunkX, barY + 8, onwardWidth, nextY - (barY + 8)),
        color: "#2C5882",
        opacity: 0.3,
        companies: next?.companies ?? [],
        title: next ? `${next.label} · ${next.count}` : row.label,
      });
    }
    bars.push({
      x: trunkX,
      y: barY,
      width: barWidth,
      height: 8,
      color: "#2C5882",
      companies: row.companies,
      title: `${row.label} · ${row.count}`,
    });
    labels.push({ x: 12, y: barY + 8, lines: [String(row.count)], size: compact ? 14 : 16, weight: 700 });
    labels.push({
      x: 12,
      y: barY + 24,
      lines: wrapLabel(row.label, compact ? 14 : 18),
      size: 12,
      weight: 700,
    });

    let exitStart = trunkX + barWidth;
    let slot = barY + 36;
    for (const exit of entry.exits) {
      const exitWidth = widthFor(exit.companies.length, scale);
      exitStart -= exitWidth;
      const title = `${exit.label} · ${exit.companies.length}`;
      const lines = wrapLabel(title, compact ? 22 : 42);
      const color = EXIT_COLOR[exit.kind] ?? "#8A7A68";
      bands.push({
        d: bandPath(exitStart, barY + 8, exitWidth, exitX, slot, exitWidth),
        color,
        opacity: 0.35,
        companies: exit.companies,
        title,
      });
      bars.push({ x: exitX, y: slot, width: exitWidth, height: 8, color, companies: exit.companies, title });
      const labelW = Math.max(...lines.map((line) => textWidth(line, labelSize)));
      const labelX = Math.max(exitX + exitWidth + 8, Math.min(exitX + exitWidth + 8, width - labelW - 8));
      labels.push({ x: Math.min(labelX, width - labelW - 8), y: slot + 8, lines, size: labelSize, weight: 400 });
      slot += lines.length * 16 + 28;
    }
  });

  return { width, height: cursor + 20, bands, bars, labels };
}
