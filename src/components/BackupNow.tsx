"use client";

import { useState } from "react";
import { runBackupNow } from "@/app/actions/backup";
import { errorText } from "@/lib/error-text";

export function BackupNow() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function run() {
    setPending(true);
    setMessage(null);
    try {
      const saved = await runBackupNow();
      const size = saved.bytes < 1024 * 1024 ? `${Math.max(1, Math.round(saved.bytes / 1024))} KB` : `${(saved.bytes / (1024 * 1024)).toFixed(1)} MB`;
      setMessage(`Backup saved (${size}).`);
    } catch (caught) {
      setMessage(errorText(caught, "The backup was not stored."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-2 flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={pending}
        className="cursor-pointer rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
        onClick={() => void run()}
      >
        {pending ? "Backing up..." : "Back up now"}
      </button>
      {message ? <p className="text-sm text-ink-muted">{message}</p> : null}
    </div>
  );
}
