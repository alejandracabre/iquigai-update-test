"use client";

import { useSyncExternalStore } from "react";
import { MoonIcon, SunIcon } from "@/components/HeaderIcons";

const KEY = "ale-crm-theme";
const listeners = new Set<() => void>();
let snapshot = "light";
let loaded = false;

function readTheme(): "light" | "dark" {
  return window.localStorage.getItem(KEY) === "dark" ? "dark" : "light";
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  if (!loaded) {
    loaded = true;
    const next = readTheme();
    document.documentElement.classList.toggle("dark", next === "dark");
    if (next !== snapshot) {
      snapshot = next;
      queueMicrotask(callback);
    }
  }
  return () => listeners.delete(callback);
}

function toggleTheme() {
  const next = snapshot === "dark" ? "light" : "dark";
  snapshot = next;
  window.localStorage.setItem(KEY, next);
  document.documentElement.classList.toggle("dark", next === "dark");
  listeners.forEach((callback) => callback());
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, () => snapshot, () => "light");
  return (
    <button
      type="button"
      className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-divider hover:text-ink"
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggleTheme}
    >
      {/* The html.dark class is set before first paint, so CSS picks the icon without waiting for hydration. */}
      <span className="dark:hidden">
        <MoonIcon />
      </span>
      <span className="hidden dark:inline">
        <SunIcon />
      </span>
    </button>
  );
}
