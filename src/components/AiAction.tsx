"use client";

import { useState } from "react";
import { crmBrand } from "@/lib/config";

export function AiAction({ prompt, children }: { prompt: string; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  if (crmBrand().hasAiKey) return children;
  return (
    <div className="flex flex-col items-start gap-1">
      <p className="text-sm text-ink-muted">Do this in Claude, ChatGPT, or Cursor</p>
      <button
        type="button"
        className="cursor-pointer text-sm font-semibold text-accent"
        onClick={() => {
          void navigator.clipboard.writeText(prompt).then(() => setCopied(true));
        }}
      >
        {copied ? "Copied" : "Copy prompt"}
      </button>
    </div>
  );
}
