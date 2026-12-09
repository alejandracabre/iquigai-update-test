"use client";

import { useEffect, useSyncExternalStore } from "react";
import { isStaleServerAction, shouldReloadStaleLogin } from "@/lib/stale-action";

const RELOAD_KEY = "crm-login-action-reload";

function subscribeLogin() {
  return () => undefined;
}

function loginNeedsFallback(stale: boolean): boolean {
  if (!stale) return false;
  try {
    const raw = sessionStorage.getItem(RELOAD_KEY);
    const parsed = raw === null ? null : Number(raw);
    const previous = parsed !== null && Number.isFinite(parsed) ? parsed : null;
    return !shouldReloadStaleLogin(Date.now(), previous);
  } catch {
    return true;
  }
}

export default function LoginError({ error }: { error: Error & { digest?: string } }) {
  const stale = isStaleServerAction(error);
  const showFallback = useSyncExternalStore(subscribeLogin, () => loginNeedsFallback(stale), () => false);

  useEffect(() => {
    if (!stale) return;
    try {
      const raw = sessionStorage.getItem(RELOAD_KEY);
      const parsed = raw === null ? null : Number(raw);
      const previous = parsed !== null && Number.isFinite(parsed) ? parsed : null;
      if (!shouldReloadStaleLogin(Date.now(), previous)) return;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch {
      return;
    }
    window.location.reload();
  }, [stale]);

  if (stale && !showFallback) {
    return <p className="px-4 py-8 text-sm text-ink-muted">Loading...</p>;
  }

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-lg bg-card p-6 shadow-paper text-center">
        {stale ? <p className="text-sm text-ink">The login page is out of date.</p> : <p className="text-sm text-ink">This page couldn&apos;t load.</p>}
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover"
        >
          Reload
        </button>
      </div>
    </main>
  );
}
