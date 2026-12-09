"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usePipelineLabels, usePipelineView, useSecondPipeline } from "@/components/PipelineProvider";
import { ownerLabel } from "@/lib/config";
import { GearIcon, MenuIcon } from "@/components/HeaderIcons";
import { AI_PILL_LABEL, GOOGLE_PILL_LABEL } from "@/lib/header-status";
import { LogoutButton } from "@/components/LogoutButton";
import { ThemeToggle } from "@/components/ThemeToggle";

export function AppHeader({ extra, current = null, inboxCount = 0 }: { extra?: ReactNode; current?: MainNavKey | null; inboxCount?: number }) {
  const brand = usePipelineView();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>("a")?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const links = [...(panelRef.current?.querySelectorAll<HTMLElement>("a") ?? [])];
      if (!links.length) return;
      event.preventDefault();
      const index = links.indexOf(document.activeElement as HTMLElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      links[(index + step + links.length) % links.length]?.focus();
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      close(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open, close]);

  return (
    <header className="relative flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          ref={buttonRef}
          type="button"
          className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink hover:bg-divider md:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen((value) => !value)}
        >
          <MenuIcon open={open} />
        </button>
        <div className="min-w-0 flex-1">
          <Link href="/" className="block truncate text-[20px] font-bold text-ink hover:text-accent sm:text-[22px]">
            {brand.name}
          </Link>
          {brand.ownerSiteUrl ? (
            <a href={brand.ownerSiteUrl} className="hidden text-xs text-ink-muted hover:text-accent md:block">
              {ownerLabel(brand.ownerSiteUrl)}
            </a>
          ) : null}
        </div>
        <div className="hidden items-center gap-2 md:flex">
          <StatusLinks />
        </div>
        <ThemeToggle />
        <LogoutButton />
        {extra}
      </div>
      <div className="flex flex-wrap items-center gap-2 md:hidden">
        <StatusLinks />
      </div>
      {open ? (
        <div ref={panelRef} id={menuId} className="rounded-lg border border-line bg-card p-1 shadow-paper md:hidden">
          <nav aria-label="Pages">
            <NavLinks current={current} inboxCount={inboxCount} vertical onSelect={() => close(false)} />
          </nav>
        </div>
      ) : null}
    </header>
  );
}

function StatusLinks() {
  const { status } = usePipelineView();
  const ai = status?.ai ?? "not_connected";
  const google = status?.google ?? "optional";
  return (
    <>
      <StatusPill href="/settings#mcp" tone={ai === "connected" ? "ok" : "bad"} label={AI_PILL_LABEL[ai]} />
      <StatusPill
        href="/settings#connections"
        tone={google === "connected" ? "ok" : google === "disconnected" ? "bad" : "off"}
        label={GOOGLE_PILL_LABEL[google]}
      />
      <Link
        href="/settings"
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-sm font-medium text-ink hover:border-accent"
      >
        <GearIcon />
        Settings
      </Link>
    </>
  );
}

const DOT: Record<"ok" | "bad" | "off", string> = {
  ok: "bg-[#2f7d4a] dark:bg-[#6cc08b]",
  bad: "bg-[#b33a3a] dark:bg-[#ef8a8a]",
  off: "bg-[#8a8178] dark:bg-[#a89e92]",
};

const PILL: Record<"ok" | "bad" | "off", string> = {
  ok: "border-[#2f7d4a]/40 dark:border-[#6cc08b]/50",
  bad: "border-[#b33a3a]/50 dark:border-[#ef8a8a]/60",
  off: "border-line",
};

function StatusPill({ href, tone, label }: { href: string; tone: "ok" | "bad" | "off"; label: string }) {
  return (
    <Link
      href={href}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border bg-card px-3 text-xs font-medium text-ink hover:border-accent ${PILL[tone]}`}
      // Next keeps same-page hash links client side, so tell the panels.
      onClick={() => window.setTimeout(() => window.dispatchEvent(new HashChangeEvent("hashchange")), 0)}
    >
      <span className={`size-2 shrink-0 rounded-full ${DOT[tone]}`} aria-hidden="true" />
      {label}
    </Link>
  );
}

const TABS = [
  { key: "job", href: "/?pipeline=job", label: "Job search" },
  { key: "fractional", href: "/?pipeline=fractional", label: "" },
  { key: "all", href: "/?pipeline=all", label: "All" },
  { key: "today", href: "/today", label: "Today" },
  { key: "inbox", href: "/inbox", label: "Inbox" },
  { key: "people", href: "/contacts", label: "Contacts" },
  { key: "performance", href: "/performance", label: "Performance" },
] as const;

export type MainNavKey = (typeof TABS)[number]["key"];

export function MainNav({ current, inboxCount = 0 }: { current?: MainNavKey | null; inboxCount?: number }) {
  return (
    <nav className="hidden flex-wrap gap-2 md:flex" aria-label="Pipelines">
      <NavLinks current={current ?? null} inboxCount={inboxCount} />
    </nav>
  );
}

function NavLinks({
  current,
  inboxCount,
  vertical = false,
  onSelect,
}: {
  current: MainNavKey | null;
  inboxCount: number;
  vertical?: boolean;
  onSelect?: () => void;
}) {
  const labels = usePipelineLabels();
  const second = useSecondPipeline();
  const tabs = TABS.filter((tab) => second || (tab.key !== "fractional" && tab.key !== "all"));
  return (
    <ul className={vertical ? "flex flex-col gap-1" : "contents"}>
      {tabs.map((tab) => {
        const active = tab.key === current;
        const base = vertical
          ? `flex w-full items-center rounded-md px-3 py-2.5 text-sm ${active ? "bg-accent font-semibold text-on-accent" : "text-ink hover:bg-divider"}`
          : `inline-flex items-center rounded-lg px-3 py-1.5 text-sm ${active ? "bg-accent text-on-accent" : "border border-line text-ink hover:border-accent"}`;
        return (
          <li key={tab.key} className={vertical ? undefined : "contents"}>
            <Link href={tab.href} aria-current={active ? "page" : undefined} className={base} onClick={onSelect}>
              {tab.key === "fractional" ? labels.fractional : tab.key === "job" ? labels.job : tab.label}
              {tab.key === "inbox" && inboxCount > 0 ? (
                <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-card px-1 text-[11px] font-semibold text-ink">
                  {inboxCount > 9 ? "9+" : inboxCount}
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
