"use client";

import { logout } from "@/app/actions/auth";
import { LogoutIcon } from "@/components/HeaderIcons";

export function LogoutButton() {
  return (
    <button
      type="button"
      className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-divider hover:text-ink"
      aria-label="Log out"
      title="Log out"
      onClick={() => void signOut()}
    >
      <LogoutIcon />
    </button>
  );
}

async function signOut() {
  await clearBoardCache();
  await logout();
}

async function clearBoardCache() {
  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration("/crm/");
      registration?.active?.postMessage({ type: "clear-cache" });
      await new Promise((resolve) => {
        const timer = window.setTimeout(resolve, 300);
        const onMessage = (event: MessageEvent) => {
          if (event.data?.type !== "cache-cleared") return;
          navigator.serviceWorker.removeEventListener("message", onMessage);
          window.clearTimeout(timer);
          resolve(null);
        };
        navigator.serviceWorker.addEventListener("message", onMessage);
      });
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith("ale-crm")).map((key) => caches.delete(key)));
    }
  } catch {
    // Logging out still continues when cache storage is unavailable.
  }
}
