"use client";

import { useSyncExternalStore } from "react";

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
    <button type="button" className="text-sm text-ink-muted hover:text-accent" onClick={toggleTheme}>
      {theme === "dark" ? "Light mode" : "Dark mode"}
    </button>
  );
}
