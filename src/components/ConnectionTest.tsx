"use client";

import { useState } from "react";

const buttonClass =
  "inline-flex h-7 cursor-pointer items-center rounded-md border border-line bg-card px-2 text-[13px] hover:border-accent disabled:opacity-60";

export function ConnectionTest({
  kind,
  onResult,
}: {
  kind: "google" | "mail" | "calendar";
  onResult?: (result: { ok: boolean; detail: string }) => void;
}) {
  const [result, setResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function run() {
    setPending(true);
    setResult(null);
    try {
      const response = await fetch("/crm/api/google/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind }),
      });
      const data = (await response.json()) as { ok?: boolean; detail?: string };
      const next = { ok: data.ok === true, detail: data.detail || "That check did not finish." };
      setResult(next);
      onResult?.(next);
    } catch {
      const next = { ok: false, detail: "That check did not finish." };
      setResult(next);
      onResult?.(next);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => void run()} disabled={pending} className={buttonClass} style={{ height: 28 }}>
        Test
      </button>
      {pending ? <span className="text-[13px] text-ink-muted">Checking</span> : null}
      {result?.ok ? <span className="text-[13px] text-[#2f7d4a]">OK</span> : null}
    </>
  );
}

export { buttonClass as connectionButtonClass };
