"use client";

import { useState } from "react";
import { pendingMatches, type scorePosting } from "@/app/actions/match";
import { postJson } from "@/lib/client-fetch";
import { crmBrand } from "@/lib/config";
import { errorText } from "@/lib/error-text";
import { matchHandoff } from "@/lib/match";

// A small "Run match" on a board card that has a job description and no
// match. With no AI key it copies a prompt for your own AI instead.
export function BoardRunMatch({ id, name, onScored }: { id: string; name: string; onScored?: (score: number) => void }) {
  const [status, setStatus] = useState<"idle" | "running" | "copied">("idle");
  const [score, setScore] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hasKey = crmBrand().hasAiKey;
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();

  async function run() {
    setError(null);
    if (!hasKey) {
      await navigator.clipboard.writeText(matchHandoff({ id, name }));
      setStatus("copied");
      return;
    }
    setStatus("running");
    try {
      const [item] = await pendingMatches([id], true);
      if (!item) throw new Error("This role did not pass the first pass.");
      const result = await postJson<Awaited<ReturnType<typeof scorePosting>>>("/crm/api/match", { ...item, force: true });
      if (result.error) throw new Error(result.error);
      if (result.matchRate == null) throw new Error("No match for this role.");
      setScore(result.matchRate);
      onScored?.(result.matchRate);
    } catch (caught) {
      setError(errorText(caught, "Couldn't match this role."));
    } finally {
      setStatus((current) => (current === "running" ? "idle" : current));
    }
  }

  if (score != null) return <span className="text-xs text-ink-muted">Match {score}</span>;
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <button
        type="button"
        disabled={status === "running"}
        className="cursor-pointer rounded px-1 font-medium text-accent disabled:text-ink-muted"
        title={hasKey ? "Match this role against your Master CV" : "Copies a prompt for your AI. Your Master CV is not in it."}
        onPointerDown={stop}
        onClick={(event) => {
          stop(event);
          void run();
        }}
      >
        {status === "running" ? "Matching..." : status === "copied" ? "Prompt copied" : hasKey ? "Run match" : "Match with your AI"}
      </button>
      {error ? <span className="text-accent-warm" title={error}>!</span> : null}
    </span>
  );
}
