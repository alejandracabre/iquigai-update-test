"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { usePipelineLabels, usePipelineView, useSecondPipeline } from "@/components/PipelineProvider";
import { ownerLabel } from "@/lib/config";
import { HeaderLinks } from "@/components/HeaderLinks";
import { LogoutButton } from "@/components/LogoutButton";
import { ThemeToggle } from "@/components/ThemeToggle";

export function AppHeader({ connected, extra }: { connected: boolean; extra?: ReactNode }) {
  const brand = usePipelineView();
  return (
    <header className="flex items-center justify-between gap-3">
      <div>
        <Link href="/" className="text-[20px] font-bold text-ink hover:text-accent sm:text-[22px]">
          {brand.name}
        </Link>
        {brand.ownerSiteUrl ? (
          <a href={brand.ownerSiteUrl} className="block text-xs text-ink-muted hover:text-accent">
            {ownerLabel(brand.ownerSiteUrl)}
          </a>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        <HeaderLinks connected={connected} />
        <ThemeToggle />
        <LogoutButton />
        {extra}
      </div>
    </header>
  );
}

const TABS = [
  { key: "job", href: "/?pipeline=job", label: "Job search" },
  { key: "fractional", href: "/?pipeline=fractional", label: "" },
  { key: "all", href: "/?pipeline=all", label: "All" },
  { key: "today", href: "/today", label: "Today" },
  { key: "inbox", href: "/inbox", label: "Inbox" },
  { key: "performance", href: "/performance", label: "Performance" },
] as const;

export type MainNavKey = (typeof TABS)[number]["key"];

export function MainNav({ current, inboxCount = 0 }: { current?: MainNavKey | null; inboxCount?: number }) {
  const labels = usePipelineLabels();
  const second = useSecondPipeline();
  const tabs = TABS.filter((tab) => second || (tab.key !== "fractional" && tab.key !== "all"));
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Pipelines">
      {tabs.map((tab) => {
        const active = tab.key === current;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center rounded-lg px-3 py-1.5 text-sm ${
              active ? "bg-accent text-on-accent" : "border border-line text-ink hover:border-accent"
            }`}
          >
            {tab.key === "fractional" ? labels.fractional : tab.key === "job" ? labels.job : tab.label}
            {tab.key === "inbox" && inboxCount > 0 ? (
              <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-card px-1 text-[11px] font-semibold text-ink">
                {inboxCount > 9 ? "9+" : inboxCount}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
