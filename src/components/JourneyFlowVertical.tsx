"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { layoutJourney } from "@/lib/journey-layout";
import type { JourneyCompany, JourneyModel } from "@/lib/metrics";

export function JourneyFlowVertical({ model, onOpen }: { model: JourneyModel; onOpen: (id: string) => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hover, setHover] = useState<{ title: string; companies: JourneyCompany[]; x: number; y: number } | null>(null);

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const measure = () => setWidth(Math.max(280, Math.round(node.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const layout = layoutJourney(model, width);
  const show = (title: string, companies: JourneyCompany[], event: MouseEvent) => {
    const bounds = frame.current?.getBoundingClientRect();
    setHover({
      title,
      companies,
      x: event.clientX - (bounds?.left ?? 0) + 12,
      y: event.clientY - (bounds?.top ?? 0) + 12,
    });
  };

  return (
    <div ref={frame} className="relative w-full" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="block h-auto w-full" role="img" aria-label="Journey flow">
        {layout.bands.map((band) => (
          <path
            key={band.d}
            d={band.d}
            fill={band.color}
            opacity={band.opacity}
            onMouseEnter={(event) => show(band.title, band.companies, event)}
          >
            <title>{band.title}</title>
          </path>
        ))}
        {layout.bars.map((bar) => (
          <rect
            key={`${bar.title}-${bar.x}-${bar.y}`}
            x={bar.x}
            y={bar.y}
            width={bar.width}
            height={bar.height}
            fill={bar.color}
            onMouseEnter={(event) => show(bar.title, bar.companies, event)}
          >
            <title>{bar.title}</title>
          </rect>
        ))}
        {layout.labels.map((label) => (
          <text key={`${label.x}-${label.y}-${label.lines.join()}`} x={label.x} y={label.y} fill="var(--text)" fontSize={label.size} fontWeight={label.weight} fontFamily="Inter, sans-serif">
            {label.lines.map((line, index) => (
              <tspan key={line} x={label.x} dy={index === 0 ? 0 : 14}>
                {line}
              </tspan>
            ))}
          </text>
        ))}
      </svg>
      {hover && hover.companies.length > 0 && (
        <div
          className="absolute z-20 max-h-40 w-56 overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-sm shadow-sm"
          style={{ left: Math.min(hover.x, width - 230), top: hover.y }}
        >
          <p className="mb-1 font-medium text-[var(--text)]">{hover.title}</p>
          <ul>
            {hover.companies.map((company) => (
              <li key={company.id}>
                <button type="button" className="block w-full truncate py-0.5 text-left text-[var(--accent)] hover:underline" onClick={() => onOpen(company.id)}>
                  {company.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
