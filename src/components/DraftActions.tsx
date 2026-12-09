"use client";

import { useState } from "react";
import { getAiQuote } from "@/app/actions/ai-spend";
import { logLinkedInDraft, markNetworkingDone, prepareFirstTouch } from "@/app/actions/drafts";
import { loadJourney } from "@/app/actions/journey";
import { AiAction } from "@/components/AiAction";
import { AiCostDialog } from "@/components/AiCostDialog";
import { handoffPrompt } from "@/lib/ai-handoff";
import { GmailDraftButtons } from "@/components/GmailDraftButtons";
import type { AiQuote } from "@/lib/ai-prices";
import { draftLayout, type DraftId } from "@/lib/drafts";

const LABELS: Record<DraftId, string> = {
  first_touch: "Draft first touch",
  cv: "Draft CV",
  cover: "Draft cover letter",
  follow_up: "Draft follow-up",
  thank_you: "Draft thank-you",
  reply: "Draft reply",
  prep: "Prep sheet",
};

const GMAIL = ["reply", "follow_up", "thank_you"] as const;
const COMING = "Coming with the CV studio: upload your CV in Settings > My CV";

export function DraftActions({ recordId, company, nextStep }: { recordId: string; company: string; nextStep: string | null }) {
  const layout = draftLayout(nextStep);
  const [more, setMore] = useState(false);
  const visible = more ? [...layout.primary, ...layout.more] : layout.primary;
  const gmail = GMAIL.filter((id) => visible.includes(id));
  const [quote, setQuote] = useState<AiQuote | null>(null);
  const [text, setText] = useState("");
  const [href, setHref] = useState("");
  const [openLabel, setOpenLabel] = useState<"Open LinkedIn" | "Find on LinkedIn">("Open LinkedIn");
  const [notice, setNotice] = useState<string | null>(null);
  const [offerDone, setOfferDone] = useState(false);
  const [prep, setPrep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);

  async function askFirst() {
    setError(null);
    setNotice(null);
    try {
      setQuote(await getAiQuote("first-touch", 1));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't check the cost.");
    }
  }

  async function writeFirst() {
    setQuote(null);
    setPending(true);
    setError(null);
    setCopied(false);
    setOfferDone(false);
    try {
      const draft = await prepareFirstTouch(recordId);
      setText(draft.text);
      setHref(draft.href);
      setOpenLabel(draft.openLabel);
    } catch (caught) {
      setText("");
      setError(caught instanceof Error ? caught.message : "Couldn't write that draft.");
    } finally {
      setPending(false);
    }
  }

  async function copy() {
    setError(null);
    try {
      await navigator.clipboard.writeText(text);
      await logLinkedInDraft(recordId);
      setCopied(true);
      setOfferDone(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't copy that.");
    }
  }

  async function markDone() {
    setPending(true);
    setError(null);
    try {
      await markNetworkingDone(recordId);
      setOfferDone(false);
      setNotice("Networking marked done.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't mark Networking done.");
    } finally {
      setPending(false);
    }
  }

  async function showPrep() {
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      const view = await loadJourney(recordId);
      const step = view.steps.find((item) => item.name === nextStep) ?? view.steps.find((item) => item.interview && item.current);
      const lines = [
        step?.interviewer ? `Interviewer: ${step.interviewer}` : null,
        step?.questions ? `Questions: ${step.questions}` : null,
        step?.prep ? `Prep: ${step.prep}` : null,
        step?.note ? step.note : null,
      ].filter((line): line is string => Boolean(line));
      setPrep(lines.join("\n") || "Add prep on the Journey timeline.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't open the prep sheet.");
    } finally {
      setPending(false);
    }
  }

  function showComing() {
    setNotice(COMING);
    setPrep(null);
    setText("");
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {visible.filter((id) => !GMAIL.includes(id as (typeof GMAIL)[number])).map((id) => (
          <AiAction key={id} prompt={handoffPrompt(id === "first_touch" ? "first touch" : id === "cover" ? "cover letter" : id === "follow_up" ? "follow-up" : LABELS[id], { recordId, company })}>
            <button
              type="button"
              disabled={pending}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-60"
              onClick={() => {
                if (id === "first_touch") void askFirst();
                else if (id === "prep") void showPrep();
                else showComing();
              }}
            >
              {LABELS[id]}
            </button>
          </AiAction>
        ))}
        {layout.more.length && !more ? (
          <button type="button" className="cursor-pointer text-sm text-accent" onClick={() => setMore(true)}>
            More drafts
          </button>
        ) : null}
      </div>
      {gmail.length ? <GmailDraftButtons recordId={recordId} company={company} kinds={[...gmail]} /> : null}
      {quote ? <AiCostDialog quote={quote} pending={pending} onCancel={() => setQuote(null)} onAccept={() => void writeFirst()} /> : null}
      {text ? (
        <div className="rounded-lg border border-line bg-card p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">LinkedIn message</p>
            <button type="button" className="cursor-pointer text-sm text-ink-muted" onClick={() => setText("")}>
              Close
            </button>
          </div>
          <p className="mt-1 text-sm text-ink-muted">Nothing is sent. Copy it, then paste it on LinkedIn.</p>
          <textarea
            value={text}
            rows={5}
            maxLength={300}
            aria-label="LinkedIn message"
            onChange={(event) => setText(event.target.value.slice(0, 300))}
            className="mt-2 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm"
          />
          <p className="mt-1 text-xs text-ink-muted">{text.length} / 300</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent" onClick={() => void copy()}>
              {copied ? "Copied" : "Copy"}
            </button>
            <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-lg border border-line px-3 py-1.5 text-sm">
              {openLabel}
            </a>
          </div>
          {offerDone ? (
            <button type="button" disabled={pending} className="mt-3 cursor-pointer text-sm text-accent disabled:opacity-60" onClick={() => void markDone()}>
              Mark Networking done
            </button>
          ) : null}
        </div>
      ) : null}
      {prep ? <p className="whitespace-pre-wrap rounded-lg border border-line bg-card p-3 text-sm">{prep}</p> : null}
      {notice ? <p className="text-sm text-ink-muted">{notice}</p> : null}
      {error ? <p className="text-sm text-accent-warm">{error}</p> : null}
    </div>
  );
}
