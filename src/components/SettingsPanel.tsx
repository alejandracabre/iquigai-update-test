"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";

const STORAGE_KEY = "crm.settings.panels";

export function SettingsPanel({
  id,
  title,
  defaultOpen = false,
  children,
}: {
  id: string;
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const open = useSyncExternalStore(subscribePanels, () => readOpen(id, defaultOpen), () => defaultOpen);

  function toggle() {
    writeOpen(id, !open);
  }

  // A link like /settings#mcp opens that panel and scrolls to it.
  useEffect(() => {
    function openFromHash() {
      const hash = window.location.hash.slice(1);
      if (hash !== id && !(id === "connections" && hash === "google")) return;
      writeOpen(id, true);
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    }
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [id]);

  return (
    <section id={id} className="scroll-mt-4 rounded-lg border border-line bg-card">
      <button
        type="button"
        className="flex h-10 w-full cursor-pointer items-center gap-2 px-3 text-left text-sm font-semibold"
        style={{ height: 40 }}
        aria-expanded={open}
        onClick={toggle}
      >
        <span aria-hidden="true" className="w-3 text-ink-muted">
          {open ? "▾" : "▸"}
        </span>
        {title}
      </button>
      {open ? <div className="border-t border-line">{children}</div> : null}
    </section>
  );
}

const panelListeners = new Set<() => void>();
const panelMemory = new Map<string, boolean>();

function subscribePanels(listener: () => void) {
  panelListeners.add(listener);
  return () => panelListeners.delete(listener);
}

function readOpen(id: string, defaultOpen: boolean): boolean {
  const remembered = panelMemory.get(id);
  if (typeof remembered === "boolean") return remembered;
  const stored = readPanels()[id];
  return typeof stored === "boolean" ? stored : defaultOpen;
}

function writeOpen(id: string, next: boolean) {
  panelMemory.set(id, next);
  const panels = readPanels();
  panels[id] = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(panels));
  } catch {
    // The panel still opens for this visit.
  }
  for (const listener of panelListeners) listener();
}

function readPanels(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, boolean>;
  } catch {
    return {};
  }
}
