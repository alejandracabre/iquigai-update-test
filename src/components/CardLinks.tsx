"use client";

import type { SyntheticEvent } from "react";
import { ScoreBadge, type ScoreDetail } from "@/components/ScoreBadge";
import { cardLinkSet, type CardLinkInput } from "@/lib/card-links";

export function CardLinks({ card, score }: { card: CardLinkInput; score?: (ScoreDetail & { score: number }) | null }) {
  const links = cardLinkSet(card);
  if (!links.website && !links.linkedin && !links.jobPost && !score) return null;
  return (
    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2.5">
      {links.website ? (
        <a {...linkProps(links.website.href)} aria-label={`Website ${links.website.label}`} className={linkClass}>
          <GlobeIcon />
          <span className="hidden max-w-[9rem] truncate md:inline">{links.website.label}</span>
        </a>
      ) : null}
      {links.linkedin ? (
        <a
          {...linkProps(links.linkedin.href)}
          aria-label={links.linkedin.title}
          title={links.linkedin.title}
          className={links.linkedin.saved ? linkClass : "inline-flex text-ink-muted"}
        >
          <LinkedInIcon saved={links.linkedin.saved} />
        </a>
      ) : null}
      {links.jobPost ? (
        <span className="inline-flex items-center gap-1">
          <a {...linkProps(links.jobPost)} aria-label="Job post" className={linkClass}>
            <JobPostIcon />
          </a>
          {score ? <ScoreBadge score={score.score} reasons={score.reasons} missing={score.missing} cost={score.cost} /> : null}
        </span>
      ) : score ? (
        <ScoreBadge score={score.score} reasons={score.reasons} missing={score.missing} cost={score.cost} />
      ) : null}
    </div>
  );
}

const linkClass = "inline-flex items-center gap-1 text-ink-muted hover:text-accent";

function linkProps(href: string) {
  return {
    href,
    target: "_blank" as const,
    rel: "noopener",
    title: href,
    onPointerDown: stop,
    onClick: stop,
  };
}

function stop(event: SyntheticEvent) {
  event.stopPropagation();
}

function GlobeIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="shrink-0">
      <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <ellipse cx="8" cy="8" rx="2.6" ry="6.25" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <path d="M2.2 8h11.6M3.2 5.2h9.6M3.2 10.8h9.6" fill="none" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

function LinkedInIcon({ saved }: { saved: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="shrink-0">
      {saved ? (
        <rect x="1" y="1" width="14" height="14" rx="2" fill="currentColor" />
      ) : (
        <rect x="1.25" y="1.25" width="13.5" height="13.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.25" strokeDasharray="2.2 1.5" />
      )}
      <path
        fill={saved ? "var(--bg-card)" : "currentColor"}
        d="M4.2 6.4h1.6v5.2H4.2V6.4Zm.8-2.5a.95.95 0 1 1 0 1.9.95.95 0 0 1 0-1.9ZM7.2 6.4h1.53v.71h.02c.21-.4.74-.82 1.52-.82 1.63 0 1.93 1.07 1.93 2.46v3.85H10.6V9.05c0-.7-.01-1.6-.98-1.6s-1.13.76-1.13 1.55v2.6H7.2V6.4Z"
      />
    </svg>
  );
}

function JobPostIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="shrink-0">
      <path
        d="M6 3.25H3.75A1.25 1.25 0 0 0 2.5 4.5v7.75c0 .69.56 1.25 1.25 1.25H11.5c.69 0 1.25-.56 1.25-1.25V10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <path d="M9 2.5h4.5V7M13.5 2.5 7.25 8.75" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
