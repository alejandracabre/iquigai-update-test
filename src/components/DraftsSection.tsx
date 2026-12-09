"use client";

import { useEffect, useRef, useState } from "react";
import { saveDraftToGmail } from "@/app/actions/drafts";
import { DraftActions } from "@/components/DraftActions";
import { GmailDraftButtons } from "@/components/GmailDraftButtons";
import { draftHandoff } from "@/lib/ai-handoff";
import { crmBrand } from "@/lib/config";
import { formatDisplayDate } from "@/lib/dates";
import { DRAFT_TYPE_LABELS, confirmCount, draftTypesFor, isDraftType, isEmailDraft, type DraftType } from "@/lib/draft-types";
import { EMPTY_TEXT } from "@/lib/drawer-empty";
import { errorText } from "@/lib/error-text";
import type { Pipeline } from "@/lib/constants";

export type SavedDraft = {
  id: string;
  type: string;
  text: string;
  createdAt: string;
  inGmail: boolean;
  personId: string | null;
};

export type DraftContact = { id: string; name: string; email?: string | null };

const button = "cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm disabled:opacity-60";
const input = "w-full rounded-lg border border-line bg-card px-2 py-1.5 text-sm";

// Types that name a person, so the menu asks who it is for.
const PERSONAL: DraftType[] = ["email_first_touch", "email_follow_up", "linkedin_message", "thank_you"];
const CV_TYPES: DraftType[] = ["tailored_cv", "cover_letter"];

export function DraftsSection({
  recordId,
  pipeline,
  company,
  role,
  nextStep,
  contacts,
  drafts,
  loading = false,
  bare = false,
  onReload,
}: {
  recordId: string;
  pipeline: Pipeline;
  company: string;
  role: string | null;
  nextStep: string | null;
  contacts: DraftContact[];
  drafts: SavedDraft[];
  // True until the card's drafts have loaded, so it never says "0" too early.
  loading?: boolean;
  // Inside a collapsible section the section shows the title and count.
  bare?: boolean;
  onReload: () => Promise<void>;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [picked, setPicked] = useState<DraftType | null>(null);
  const [contactId, setContactId] = useState("");
  const [copied, setCopied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const types = draftTypesFor(pipeline);
  const hasAiKey = crmBrand().hasAiKey;
  const contact = contacts.find((item) => item.id === contactId) ?? null;

  useEffect(() => {
    if (!menuOpen) return;
    function close(event: MouseEvent) {
      if (!menu.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", key, true);
    };
  }, [menuOpen]);

  function pick(type: DraftType) {
    setPicked(type);
    setMenuOpen(false);
    setCopied(false);
    setContactId(contacts[0]?.id ?? "");
  }

  async function refresh() {
    setRefreshing(true);
    try {
      await onReload();
    } finally {
      setRefreshing(false);
    }
  }

  const prompt = picked ? draftHandoff(picked, { recordId, company, role, contact: contact?.name ?? null }) : "";

  return (
    <div className="flex flex-col gap-3">
      <div className={`flex items-center gap-2 ${bare ? "justify-end" : "justify-between"}`}>
        {bare ? null : (
          <h3 className="text-[13px] font-semibold">
            Drafts {loading ? null : <span className="text-ink-muted">{drafts.length}</span>}
          </h3>
        )}
        <div ref={menu} className="relative">
          <button type="button" aria-haspopup="menu" aria-expanded={menuOpen} className={button} onClick={() => setMenuOpen((value) => !value)}>
            New draft ▾
          </button>
          {menuOpen ? (
            <div role="menu" className="absolute right-0 top-full z-30 mt-1 flex w-56 flex-col rounded-lg border border-line bg-card p-1 shadow-paper">
              {types.map((type) => (
                <button key={type} type="button" role="menuitem" className="cursor-pointer rounded-md px-3 py-2 text-left text-sm hover:bg-divider" onClick={() => pick(type)}>
                  {DRAFT_TYPE_LABELS[type]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {picked ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">New {DRAFT_TYPE_LABELS[picked].toLowerCase()}</p>
            <button type="button" className="cursor-pointer text-ink-muted" onClick={() => setPicked(null)}>
              Close
            </button>
          </div>
          {CV_TYPES.includes(picked) ? (
            <p className="text-ink-muted">Built from your Master CV only. Missing facts stay as [confirm: ...] for you to fill in.</p>
          ) : null}
          {PERSONAL.includes(picked) ? (
            contacts.length ? (
              <label className="flex flex-col gap-1 text-[13px] text-ink-muted">
                For
                <select className={input} value={contactId} onChange={(event) => setContactId(event.target.value)}>
                  {contacts.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="text-ink-muted">No contacts on this card yet. Add one under Contacts to address it.</p>
            )
          ) : null}
          {hasAiKey && picked === "linkedin_message" ? (
            <DraftActions recordId={recordId} company={company} nextStep={nextStep} only={["first_touch"]} />
          ) : null}
          {hasAiKey && (picked === "email_follow_up" || picked === "thank_you") ? (
            <GmailDraftButtons recordId={recordId} company={company} kinds={[picked === "thank_you" ? "thank_you" : "follow_up"]} />
          ) : null}
          <p className="text-ink-muted">
            {hasAiKey && (picked === "linkedin_message" || picked === "email_follow_up" || picked === "thank_you") ? "Or copy" : "Copy"} this prompt into Claude, ChatGPT, or Cursor with the CRM connected. The draft appears here when it is saved.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent"
              onClick={() => void navigator.clipboard.writeText(prompt).then(() => setCopied(true))}
            >
              {copied ? "Copied" : "Copy prompt"}
            </button>
            <button type="button" className={button} disabled={refreshing} onClick={() => void refresh()}>
              {refreshing ? "Checking..." : "Check for new drafts"}
            </button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-ink-muted">{EMPTY_TEXT.draftsLoading}</p>
      ) : drafts.length ? (
        <ul className="flex flex-col gap-2">
          {drafts.map((draft) => (
            <DraftRow key={draft.id} draft={draft} company={company} contacts={contacts} onSaved={refresh} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">No drafts yet.</p>
      )}
      <p className="text-xs text-ink-muted">Nothing is ever sent. Email drafts go to Gmail drafts only.</p>
    </div>
  );
}

function DraftRow({ draft, company, contacts, onSaved }: { draft: SavedDraft; company: string; contacts: DraftContact[]; onSaved: () => Promise<void> }) {
  const type = isDraftType(draft.type) ? draft.type : null;
  const label = type ? DRAFT_TYPE_LABELS[type] : draft.type;
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [personId, setPersonId] = useState(draft.personId ?? contacts[0]?.id ?? "");
  const [subject, setSubject] = useState(type ? defaultSubject(type, company) : company);
  const [pending, setPending] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirms = type && CV_TYPES.includes(type) ? confirmCount(draft.text) : 0;
  const email = type ? isEmailDraft(type) : false;
  const chosen = contacts.find((item) => item.id === personId) ?? null;

  async function save() {
    setPending(true);
    setError(null);
    try {
      const saved = await saveDraftToGmail({ draftId: draft.id, personId, subject });
      setLink(saved.url);
      setAsking(false);
      await onSaved();
    } catch (caught) {
      setError(errorText(caught, "Couldn't save that to Gmail drafts."));
    } finally {
      setPending(false);
    }
  }

  return (
    <li className="rounded-lg border border-line p-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold">{label}</span>
        <span className="text-xs text-ink-muted">{formatDisplayDate(new Date(draft.createdAt))}</span>
        {confirms ? <span className="rounded-full bg-accent-warm/15 px-2 py-0.5 text-xs text-accent-warm">{confirms} [confirm] left</span> : null}
        {draft.inGmail || link ? <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">In Gmail drafts</span> : null}
        <span className="ml-auto flex gap-2">
          <button type="button" className="cursor-pointer text-xs text-accent" onClick={() => setOpen((value) => !value)}>
            {open ? "Hide" : "Open"}
          </button>
          <button
            type="button"
            className="cursor-pointer text-xs text-accent"
            onClick={() => void navigator.clipboard.writeText(draft.text).then(() => setCopied(true))}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </span>
      </div>
      {open ? <p className="mt-2 whitespace-pre-wrap text-sm">{draft.text}</p> : null}
      {email && !draft.inGmail && !link ? (
        asking ? (
          <div className="mt-2 flex flex-col gap-2 rounded-lg border border-line p-2">
            {contacts.length ? (
              <label className="flex flex-col gap-1 text-[13px] text-ink-muted">
                To
                <select className={input} value={personId} onChange={(event) => setPersonId(event.target.value)}>
                  {contacts.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.email ? `${item.name} (${item.email})` : `${item.name} (no email)`}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="text-ink-muted">Add a contact with an email to this card first.</p>
            )}
            <label className="flex flex-col gap-1 text-[13px] text-ink-muted">
              Subject
              <input className={input} value={subject} onChange={(event) => setSubject(event.target.value)} />
            </label>
            <p className="text-ink-muted">Save this to Gmail drafts{chosen ? ` for ${chosen.name}` : ""}? Nothing is sent.</p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pending || !chosen?.email}
                className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent disabled:opacity-60"
                onClick={() => void save()}
              >
                {pending ? "Saving..." : "Save to Gmail drafts"}
              </button>
              <button type="button" className={button} onClick={() => setAsking(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="mt-2 cursor-pointer text-xs font-semibold text-accent" onClick={() => setAsking(true)}>
            Save to Gmail drafts
          </button>
        )
      ) : null}
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer" className="mt-1 block text-xs text-accent">
          Open in Gmail
        </a>
      ) : null}
      {error ? <p className="mt-1 text-xs text-accent-warm">{error}</p> : null}
    </li>
  );
}

function defaultSubject(type: DraftType, company: string): string {
  if (type === "email_follow_up") return "Following up";
  if (type === "thank_you") return "Thank you";
  return company;
}
