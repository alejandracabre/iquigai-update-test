"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveAiLimit } from "@/app/actions/ai-spend";
import { formatUsd } from "@/lib/ai-prices";
import { errorText } from "@/lib/error-text";

export function AiSpending({
  limit,
  spent,
  runs,
}: {
  limit: number;
  spent: number;
  runs: { id: string; when: string; label: string; cost: string }[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(String(limit));
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    setMessage(null);
    try {
      await saveAiLimit(Number(value));
      setMessage("Saved");
      router.refresh();
    } catch (error) {
      setMessage(errorText(error, "Couldn't save the limit."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 px-3 py-3 text-[13px]">
      <p>
        This month: {formatUsd(spent)} of {formatUsd(limit)}
      </p>
      <label className="flex flex-wrap items-center gap-2">
        Monthly limit
        <input
          aria-label="Monthly limit"
          inputMode="decimal"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="h-7 w-24 rounded-lg border border-line bg-card px-2"
          style={{ height: 28 }}
        />
        <button type="button" disabled={pending} className="rounded-lg border border-line px-2 text-[13px]" style={{ height: 28 }} onClick={() => void save()}>
          {pending ? "Saving..." : "Save"}
        </button>
      </label>
      {message ? <p className="text-ink-muted">{message}</p> : null}
      {runs.length ? (
        <ul className="flex flex-col gap-1">
          {runs.map((run) => (
            <li key={run.id}>
              {run.when} · {run.label} · {run.cost}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-muted">No AI runs yet.</p>
      )}
    </div>
  );
}
