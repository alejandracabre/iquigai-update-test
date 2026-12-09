"use client";

import { useState } from "react";
import { sankey, sankeyLeft, sankeyLinkHorizontal, type SankeyNode } from "d3-sankey";
import type { FlowModel } from "@/lib/metrics";

type Node = { id: string; title: string };
type Link = { source: string; target: string; value: number; companies: string[] };

export function SankeyChart({ flow }: { flow: FlowModel }) {
  const [hover, setHover] = useState<string[] | null>(null);
  const width = 720;
  const height = Math.max(280, flow.nodes.filter((node) => node.id !== "start").length * 28);
  if (!flow.links.length) return <p className="text-sm text-ink-muted">No records in this range.</p>;
  const layout = sankey<Node, Link>()
    .nodeId((node) => node.id)
    .nodeAlign(sankeyLeft)
    .nodeWidth(10)
    .nodePadding(18)
    .nodeSort(null)
    .extent([
      [148, 8],
      [width - 210, height - 8],
    ]);
  const graph = layout({
    nodes: flow.nodes.map((node) => ({ ...node })),
    links: flow.links.map((link) => ({ ...link })),
  });
  const path = sankeyLinkHorizontal<Node, Link>();
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Flow" className="h-auto w-full">
        {graph.links.map((link) => {
          const source = link.source as SankeyNode<Node, Link>;
          const target = link.target as SankeyNode<Node, Link>;
          const names = (link as Link).companies ?? [];
          return (
            <path
              key={`${source.id}-${target.id}`}
              d={path(link) ?? ""}
              fill="none"
              stroke="var(--accent)"
              strokeOpacity={0.35}
              strokeWidth={Math.max(1, link.width ?? 1)}
              onMouseEnter={() => setHover(names)}
              onMouseLeave={() => setHover(null)}
            >
              <title>{names.join(", ")}</title>
            </path>
          );
        })}
        {graph.nodes.map((node) => {
          if (node.id === "start") return null;
          const x0 = node.x0 ?? 0;
          const x1 = node.x1 ?? 0;
          const y0 = node.y0 ?? 0;
          const y1 = node.y1 ?? 0;
          const title = node.title || node.id;
          const labelLeft = x0 < width / 2;
          return (
            <g key={node.id}>
              <rect x={x0} y={y0} width={Math.max(1, x1 - x0)} height={Math.max(1, y1 - y0)} fill="var(--accent)" />
              <text
                x={labelLeft ? x0 - 8 : x1 + 8}
                y={(y0 + y1) / 2 + 4}
                textAnchor={labelLeft ? "end" : "start"}
                fill="var(--text)"
                stroke="var(--bg-card)"
                strokeWidth={4}
                paintOrder="stroke"
                fontSize={12}
              >
                {title} · {Math.round(node.value ?? 0)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-2 text-xs leading-5 text-ink-muted">{hover?.length ? hover.join(", ") : "Hover a link to see the companies."}</p>
    </div>
  );
}
