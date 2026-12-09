"use client";

import { Bar, BarChart, CartesianGrid, ComposedChart, LabelList, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CountRow, SourceRow, WeekRow } from "@/lib/metrics";
import { percentLabel } from "@/lib/metrics";

function outcomeColor(label: string): string {
  if (label === "Ghosted" || label === "No response") return "#8A7A68";
  if (label === "Not eligible" || label === "Role closed") return "var(--text-muted)";
  return "var(--accent-warm)";
}

const axis = { fill: "var(--text-muted)", fontSize: 12 };
const tip = { background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text)", fontSize: 12 };

export function FunnelChart({ rows }: { rows: CountRow[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 72 }}>
        <CartesianGrid stroke="var(--chart-grid)" horizontal={false} />
        <XAxis type="number" tick={axis} allowDecimals={false} />
        <YAxis type="category" dataKey="label" width={110} tick={axis} />
        <Tooltip contentStyle={tip} formatter={(value, _name, item) => {
          const percent = (item.payload as CountRow | undefined)?.percent;
          const count = typeof value === "number" ? value : Number(value ?? 0);
          return [percent == null ? String(count) : `${count} (${percentLabel(percent)} of previous)`, "Count"];
        }} />
        <Bar dataKey="count" fill="var(--accent)" radius={2}>
          <LabelList
            content={(props) => {
              const index = typeof props.index === "number" ? props.index : 0;
              const row = rows[index];
              if (!row) return null;
              const x = Number(props.x ?? 0) + Number(props.width ?? 0) + 6;
              const y = Number(props.y ?? 0) + Number(props.height ?? 0) / 2 + 4;
              const text = row.percent == null ? String(row.count) : `${row.count} · ${percentLabel(row.percent)}`;
              return (
                <text x={x} y={y} fill="var(--text)" fontSize={12}>
                  {text}
                </text>
              );
            }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function OutcomesChart({ rows }: { rows: CountRow[] }) {
  const point = { name: "Closed", ...Object.fromEntries(rows.map((row) => [row.label, row.count])) };
  return (
    <ResponsiveContainer width="100%" height={140}>
      <BarChart data={[point]} layout="vertical" margin={{ left: 8, right: 16 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="name" hide />
        <Tooltip contentStyle={tip} />
        <Legend wrapperStyle={{ color: "var(--text)", fontSize: 12 }} />
        {rows.map((row) => (
          <Bar key={row.label} dataKey={row.label} stackId="end" fill={outcomeColor(row.label)} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function WeekChart({ rows, countLabel, lineLabel }: { rows: WeekRow[]; countLabel: string; lineLabel: string }) {
  const data = rows.map((row) => ({ week: row.label, [countLabel]: row.count, [lineLabel]: row.replies }));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
        <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
        <XAxis dataKey="week" tick={axis} interval={1} />
        <YAxis tick={axis} allowDecimals={false} />
        <Tooltip contentStyle={tip} />
        <Legend wrapperStyle={{ color: "var(--text)", fontSize: 12 }} />
        <Bar dataKey={countLabel} fill="var(--accent)" radius={2} />
        <Line dataKey={lineLabel} stroke="var(--accent-warm)" strokeWidth={2} dot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function SourceChart({ rows }: { rows: SourceRow[] }) {
  const data = rows.map((row) => ({
    source: row.label,
    Count: row.count,
    "Reply rate": Math.round(row.replyRate * 100),
    "Interview rate": Math.round(row.interviewRate * 100),
  }));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data}>
        <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
        <XAxis dataKey="source" tick={axis} />
        <YAxis tick={axis} />
        <Tooltip contentStyle={tip} />
        <Legend wrapperStyle={{ color: "var(--text)", fontSize: 12 }} />
        <Bar dataKey="Count" fill="var(--accent)" />
        <Bar dataKey="Reply rate" fill="var(--accent-hover)" />
        <Bar dataKey="Interview rate" fill="var(--accent-warm)" />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Histogram({ rows }: { rows: CountRow[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={rows}>
        <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
        <XAxis dataKey="label" tick={axis} />
        <YAxis tick={axis} allowDecimals={false} />
        <Tooltip contentStyle={tip} />
        <Bar dataKey="count" fill="var(--accent)" radius={2} />
      </BarChart>
    </ResponsiveContainer>
  );
}
