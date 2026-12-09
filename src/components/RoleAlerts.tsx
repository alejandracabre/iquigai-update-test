"use client";

import { useState } from "react";
import Link from "next/link";
import { dismissRoleAlert } from "@/app/actions/roles";
import { errorText } from "@/lib/error-text";

export function RoleAlerts({
  items,
}: {
  items: { id: string; recordId: string; company: string; stage: string; title: string; url: string }[];
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const visible = items.filter((item) => !hidden.includes(item.id));
  if (!visible.length) return null;

  async function dismiss(id: string) {
    setError(null);
    try {
      await dismissRoleAlert(id);
      setHidden((current) => [...current, id]);
    } catch (caught) {
      setError(errorText(caught, "Couldn't dismiss that role."));
    }
  }

  return (
    <section aria-labelledby="new-roles">
      <h2 id="new-roles" className="text-base font-semibold">
        New PM roles
        <span className="ml-2 text-sm font-normal text-ink-muted">{visible.length}</span>
      </h2>
      <ul className="mt-2 flex flex-col gap-2">
        {visible.map((item) => (
          <li key={item.id} className="rounded-lg border border-line bg-card p-3">
            <h3 className="font-semibold">{item.company}</h3>
            {item.stage === "Discarded" || item.stage === "Lost" ? (
              <p className="text-sm">New role at a company you were discarded from</p>
            ) : null}
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-sm text-accent">
              {item.title}
            </a>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={`/?ids=${item.recordId}`} className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 py-2 text-sm">
                Open card
              </Link>
              <button type="button" className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-line px-3 py-2 text-sm" onClick={() => void dismiss(item.id)}>
                Got it
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error ? <p className="mt-2 text-sm text-accent-warm">{error}</p> : null}
    </section>
  );
}
