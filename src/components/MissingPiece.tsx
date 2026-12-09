"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Side = -1 | 0 | 1;
type Shape = { top: Side; right: Side; bottom: Side; left: Side };

const SHAPES: Shape[] = [
  { top: 0, right: 1, bottom: 1, left: 0 },
  { top: 0, right: -1, bottom: -1, left: -1 },
  { top: 0, right: 1, bottom: 1, left: 1 },
  { top: 0, right: 0, bottom: -1, left: -1 },
  { top: -1, right: -1, bottom: 0, left: 0 },
  { top: 1, right: 1, bottom: 0, left: 1 },
  { top: -1, right: 1, bottom: 0, left: -1 },
];

const MISSING_SHAPE: Shape = { top: 1, right: 0, bottom: 0, left: -1 };

const PLACED = [
  "var(--accent)",
  "var(--accent-hover)",
  "color-mix(in srgb, var(--accent) 68%, white)",
  "color-mix(in srgb, var(--accent) 42%, var(--bg))",
  "var(--divider)",
  "color-mix(in srgb, var(--divider) 62%, var(--status-ghosted))",
  "color-mix(in srgb, var(--accent) 24%, var(--divider))",
] as const;

const MISSING = "var(--accent-warm)";

export function MissingPiece() {
  const router = useRouter();
  const slotRef = useRef<HTMLDivElement>(null);
  const pieceRef = useRef<HTMLButtonElement>(null);
  const [placed, setPlaced] = useState(false);

  function snap() {
    const piece = pieceRef.current;
    const slot = slotRef.current;
    if (!piece || !slot || placed) return;
    setPlaced(true);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = piece.getBoundingClientRect();
    const to = slot.getBoundingClientRect();
    piece.style.animation = "none";
    piece.style.transition = reduce ? "none" : "transform 320ms ease";
    piece.style.transform = `translate(${to.left - from.left}px, ${to.top - from.top}px) rotate(0deg)`;
    window.setTimeout(() => router.push("/"), reduce ? 40 : 360);
  }

  return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-6">
      <div className="grid grid-cols-4 rounded-xl border border-line bg-card p-3 shadow-paper" aria-hidden="true">
        {PLACED.map((color, index) => (
          <div key={index} className="missing-cell">
            <Piece color={color} shape={SHAPES[index]} />
          </div>
        ))}
        <div ref={slotRef} className="missing-cell">
          <Piece color="var(--text-muted)" shape={MISSING_SHAPE} outline />
        </div>
      </div>
      <button
        ref={pieceRef}
        type="button"
        className="missing-cell missing-loose cursor-pointer"
        aria-label="Put the missing piece in the slot"
        disabled={placed}
        onClick={snap}
      >
        <Piece color={MISSING} shape={MISSING_SHAPE} />
      </button>
      <style>{`
        .missing-cell {
          width: 52px;
          height: 52px;
          flex: none;
        }
        .missing-loose {
          border: 0;
          padding: 0;
          background: transparent;
          appearance: none;
          box-shadow: none;
          filter: drop-shadow(0 8px 14px color-mix(in srgb, #2a2420 22%, transparent));
          transform: rotate(-12deg);
          animation: missing-wiggle 2.6s ease-in-out infinite;
        }
        .missing-loose:focus,
        .missing-loose:focus-visible {
          outline: none;
        }
        @media (min-width: 40rem) {
          .missing-cell { width: 64px; height: 64px; }
        }
        .missing-loose:hover {
          animation: none;
          transform: translate(-14px, 10px) rotate(-4deg);
        }
        @keyframes missing-wiggle {
          0%, 100% { transform: rotate(-14deg); }
          50% { transform: rotate(-6deg); }
        }
        @media (prefers-reduced-motion: reduce) {
          .missing-loose, .missing-loose:hover {
            animation: none;
            transform: rotate(-12deg);
          }
        }
      `}</style>
    </div>
  );
}

function Piece({ color, shape, outline = false }: { color: string; shape: Shape; outline?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className="block h-full w-full overflow-visible" aria-hidden="true">
      <path
        d={piecePath(shape)}
        fill={outline ? "none" : color}
        stroke={outline ? color : color}
        strokeWidth={outline ? 2.4 : 1}
        strokeDasharray={outline ? "4 3.5" : undefined}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function piecePath(shape: Shape): string {
  return [
    "M 8 8",
    edge(8, 8, 92, 8, shape.top),
    edge(92, 8, 92, 92, shape.right),
    edge(92, 92, 8, 92, shape.bottom),
    edge(8, 92, 8, 8, shape.left),
    "Z",
  ].join(" ");
}

function edge(ax: number, ay: number, bx: number, by: number, kind: Side): string {
  if (kind === 0) return `L ${bx} ${by}`;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = uy;
  const ny = -ux;
  const neck = len * 0.15;
  const depth = len * 0.2;
  const mid = len / 2;
  const n1x = ax + ux * (mid - neck);
  const n1y = ay + uy * (mid - neck);
  const n2x = ax + ux * (mid + neck);
  const n2y = ay + uy * (mid + neck);
  const cx = ax + ux * mid + nx * depth * kind;
  const cy = ay + uy * mid + ny * depth * kind;
  const shoulder = depth * 0.62 * kind;
  const bulb = neck * 1.45;
  return [
    `L ${n(n1x)} ${n(n1y)}`,
    `C ${n(n1x + nx * shoulder)} ${n(n1y + ny * shoulder)} ${n(cx - ux * bulb)} ${n(cy - uy * bulb)} ${n(cx)} ${n(cy)}`,
    `C ${n(cx + ux * bulb)} ${n(cy + uy * bulb)} ${n(n2x + nx * shoulder)} ${n(n2y + ny * shoulder)} ${n(n2x)} ${n(n2y)}`,
    `L ${bx} ${by}`,
  ].join(" ");
}

function n(value: number): string {
  return value.toFixed(1);
}
