"use client";

import { useState } from "react";
import { getAiQuote } from "@/app/actions/ai-spend";
import { prepareGmailDraft, saveGmailDraft } from "@/app/actions/drafts";
import { AiAction } from "@/components/AiAction";
import { AiCostDialog } from "@/components/AiCostDialog";
import { handoffPrompt } from "@/lib/ai-handoff";
import type { AiQuote } from "@/lib/ai-prices";

const KINDS = [
  { id: "reply", label: "Draft reply" },
  { id: "follow_up", label: "Draft follow-up" },
  { id: "thank_you", label: "Draft thank-you" },
] as const;

type Kind = (typeof KINDS)[number]["id"];

export function GmailDraftButtons({
  recordId,
  company,
  why,
  kinds = KINDS.map((item) => item.id),
}: {
  recordId: string;
  company: string;
  why?: string | null;
  kinds?: Kind[];
}) {
  const shown = KINDS.filter((item) => kinds.includes(item.id));
  const [kind, setKind] = useState<Kind | null>(null);
  const [quote, setQuote] = useState<AiQuote | null>(null);
  const [text, setText] = useState("");
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [threadId, setThreadId] = useState<string | null>(null);
  const [inReplyTo, setInReplyTo] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function ask(next: Kind) {
    setError(null);
    setLink(null);
    try {
      setQuote(await getAiQuote("gmail", 1));
      setKind(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't check the cost.");
    }
  }

  async function open() {
    if (!kind) return;
    setLink(null);
    setError(null);
    setPending(true);
    const next = kind;
    try {
      const draft = await prepareGmailDraft({ recordId, kind: next, why });
      setText(draft.text);
      setTo(draft.to);
      setSubject(draft.subject);
      setThreadId(draft.threadId);
      setInReplyTo(draft.inReplyTo);
    } catch (caught) {
      setText("");
      setError(caught instanceof Error ? caught.message : "Couldn't write that draft.");
    } finally {
      setPending(false);
    }
  }

  async function save() {
    setPending(true);
    setError(null);
    try {
      const saved = await saveGmailDraft({ recordId, to, subject, body: text, threadId, inReplyTo });
      setLink(saved.url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save that draft.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {shown.length ? (
        <div className="flex flex-wrap gap-2">
          {shown.map((item) => (
            <AiAction key={item.id} prompt={handoffPrompt(item.id === "follow_up" ? "follow-up" : item.label, { recordId, company })}>
              <button type="button" className={button} disabled={pending} onClick={() => void ask(item.id)}>
                {item.label}
              </button>
            </AiAction>
          ))}
        </div>
      ) : null}
      {quote && kind ? (
        <AiCostDialog
          quote={quote}
          pending={pending}
          onCancel={() => {
            setQuote(null);
            setKind(null);
          }}
          onAccept={() => {
            setQuote(null);
            void open();
          }}
        />
      ) : null}
      {kind && !quote ? (
        <div className="rounded-lg border border-line bg-card p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">{company}</p>
            <button type="button" className="cursor-pointer text-sm text-ink-muted" onClick={() => setKind(null)}>
              Close
            </button>
          </div>
          <p className="mt-1 text-sm text-ink-muted">Nothing is sent. Saving puts this in Gmail drafts.</p>
          <label className="mt-3 flex flex-col gap-1 text-sm">
            <span className="text-ink-muted">To</span>
            <input value={to} onChange={(event) => setTo(event.target.value)} className="rounded-lg border border-line bg-card px-2 py-2" />
          </label>
          <label className="mt-2 flex flex-col gap-1 text-sm">
            <span className="text-ink-muted">Subject</span>
            <input value={subject} onChange={(event) => setSubject(event.target.value)} className="rounded-lg border border-line bg-card px-2 py-2" />
          </label>
          <textarea
            value={text}
            rows={7}
            aria-label="Draft"
            onChange={(event) => setText(event.target.value)}
            className="mt-2 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={pending || !text.trim()}
            className="mt-3 cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
            onClick={() => void save()}
          >
            {pending ? "Working..." : "Save to Gmail drafts"}
          </button>
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className="mt-2 block text-sm text-accent">
              Open in Gmail
            </a>
          ) : null}
          {error ? <p className="mt-2 text-sm text-accent-warm">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

const button = "inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-line px-3 py-2 text-sm";
