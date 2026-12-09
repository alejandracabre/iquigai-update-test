"use client";

import { useState } from "react";
import Link from "next/link";
import { completeFollowUp, snoozeFollowUp } from "@/app/actions/follow-ups";
import { GmailDraftButtons } from "@/components/GmailDraftButtons";
import { errorText } from "@/lib/error-text";

export type TodayItem = {
  recordId: string;
  ruleId: string;
  basisKey: string;
  company: string;
  pipelineName?: string;
  why: string;
  dueLabel: string;
  bucket: "overdue" | "today" | "week";
};

const SECTIONS: { id: TodayItem["bucket"]; title: string }[] = [
  { id: "overdue", title: "Overdue" },
  { id: "today", title: "Due today" },
  { id: "week", title: "This week" },
];

export function TodayList({ items }: { items: TodayItem[] }) {
  const [snoozeKey, setSnoozeKey] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function run(action: () => Promise<void>) {
    setError(null);
    setPending(true);
    try {
      await action();
      setSnoozeKey(null);
    } catch (caught) {
      setError(errorText(caught, "Couldn't update that follow-up."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {items.length === 0 ? <p className="text-sm text-ink-muted">Nothing due.</p> : null}
      {SECTIONS.map((section) => {
        const rows = items.filter((item) => item.bucket === section.id);
        return (
          <section key={section.id} aria-labelledby={`due-${section.id}`}>
            <h2 id={`due-${section.id}`} className="text-base font-semibold">
              {section.title}
              <span className="ml-2 text-sm font-normal text-ink-muted">{rows.length}</span>
            </h2>
            {rows.length === 0 ? <p className="mt-2 text-sm text-ink-muted">None</p> : null}
            <ul className="mt-2 flex flex-col gap-2">
              {rows.map((item) => {
                const key = `${item.recordId}:${item.ruleId}:${item.basisKey}`;
                return (
                  <li
                    key={key}
                    className="rounded-lg border border-line bg-card p-3"
                    style={item.bucket === "overdue" ? { borderLeft: "3px solid #C4841D" } : undefined}
                  >
                    <h3 className="font-semibold">{item.company}</h3>
                    {item.pipelineName ? <p className="text-xs text-ink-muted">{item.pipelineName}</p> : null}
                    <p className="text-sm text-ink-muted">{item.why}</p>
                    <p className="text-xs text-ink-muted">{item.dueLabel}</p>
                    <div className="mt-3">
                      <GmailDraftButtons recordId={item.recordId} company={item.company} why={item.why} />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={button}
                        disabled={pending}
                        onClick={() => void run(() => completeFollowUp(item))}
                      >
                        Mark done
                      </button>
                      <button type="button" className={button} onClick={() => setSnoozeKey(snoozeKey === key ? null : key)}>
                        Snooze
                      </button>
                      <Link href={`/?ids=${item.recordId}`} className={button}>
                        Open card
                      </Link>
                    </div>
                    {snoozeKey === key ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button type="button" className={button} disabled={pending} onClick={() => void run(() => snoozeFollowUp({ ...item, preset: "2" }))}>
                          2 days
                        </button>
                        <button type="button" className={button} disabled={pending} onClick={() => void run(() => snoozeFollowUp({ ...item, preset: "7" }))}>
                          1 week
                        </button>
                        <input
                          type="date"
                          value={date}
                          onChange={(event) => setDate(event.target.value)}
                          className="rounded-lg border border-line bg-card px-2 py-2 text-sm"
                          aria-label={`Snooze ${item.company} until`}
                        />
                        <button
                          type="button"
                          className={button}
                          disabled={pending || !date}
                          onClick={() => void run(() => snoozeFollowUp({ ...item, preset: "date", date }))}
                        >
                          Save date
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {error ? <p className="text-sm text-accent-warm">{error}</p> : null}
    </div>
  );
}

const button = "inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-line px-3 py-2 text-sm";

