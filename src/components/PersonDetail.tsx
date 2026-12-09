"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { linkPersonToCard, newContactCompany, renameContact, savePerson, setContactCompany, unlinkPersonFromCard } from "@/app/actions/people";
import { CONTACT_ROLES } from "@/lib/contact-roles";
import type { CompanyRef } from "@/lib/contact-fixes";
import { errorText } from "@/lib/error-text";
import { PERSON_STATUSES, RELATIONSHIPS, RELATIONSHIP_LABELS, type Relationship } from "@/lib/people";

type Person = {
  id: string;
  name: string;
  title: string | null;
  email: string | null;
  linkedinUrl: string | null;
  relationship: Relationship;
  status: string;
  notes: string | null;
  nextStep: string | null;
  nextStepDate: string;
  lastTouchLabel: string | null;
  source: string;
  companyId: string | null;
  companyName: string | null;
  companyCardIds: string[];
  companySuggestion: CompanyRef | null;
  needsName: boolean;
  suggestedName: string | null;
};

type LinkRow = { id: string; role: string | null; outreachLabel: string | null; record: { id: string; name: string; pipeline: string; stage: string } };
type HistoryRow = { id: string; dateLabel: string; kind: "touch" | "outreach"; summary: string; card: string };

const input = "w-full rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink";
const button = "cursor-pointer rounded-lg border border-line px-3 py-2 text-sm font-semibold text-accent disabled:opacity-60";
const small = "cursor-pointer rounded-lg border border-line px-2 py-1 text-xs font-semibold text-accent disabled:opacity-60";
const primary = "cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60";

export function PersonDetail({
  person,
  links,
  history,
  cards,
  companies,
}: {
  person: Person;
  links: LinkRow[];
  history: HistoryRow[];
  cards: { id: string; name: string; pipeline: string }[];
  companies: CompanyRef[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href="/contacts" className="text-accent hover:underline">
          Contacts
        </Link>
        <span className="text-ink-muted">/</span>
        <span className="min-w-0 break-all font-semibold">{person.name}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
        <Details person={person} companies={companies} />
        <div className="flex flex-col gap-4">
          <Cards personId={person.id} links={links} cards={cards} />
          <History items={history} lastTouch={person.lastTouchLabel} />
        </div>
      </div>
    </div>
  );
}

function Details({ person, companies }: { person: Person; companies: CompanyRef[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  async function submit(form: FormData) {
    setPending(true);
    setMessage(null);
    const value = (key: string) => String(form.get(key) ?? "");
    try {
      await savePerson(person.id, {
        name: value("name"),
        title: value("title"),
        email: value("email"),
        linkedinUrl: value("linkedinUrl"),
        relationship: value("relationship") as Relationship,
        status: value("status") as (typeof PERSON_STATUSES)[number],
        nextStep: value("nextStep"),
        nextStepDate: value("nextStepDate"),
        notes: value("notes"),
      });
      setMessage("Saved");
      router.refresh();
    } catch (caught) {
      setMessage(errorText(caught, "Couldn't save this contact."));
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-card p-4" aria-labelledby="person-details">
      <h1 id="person-details" className="break-all text-lg font-semibold">
        {person.name}
      </h1>
      {/* The key resets the fields after "Use this" renames the contact. */}
      <form key={person.name} action={submit} className="flex flex-col gap-3 text-sm">
        <Field label="Name">
          <input name="name" required defaultValue={person.name} className={input} />
        </Field>
        {person.needsName ? <NameHint personId={person.id} suggestion={person.suggestedName} /> : null}
        <Field label="Title">
          <input name="title" defaultValue={person.title ?? ""} placeholder="No title yet" className={input} />
        </Field>
        <CompanyPicker person={person} companies={companies} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Relationship">
            <select name="relationship" defaultValue={person.relationship} className={input}>
              {RELATIONSHIPS.map((key) => (
                <option key={key} value={key}>
                  {RELATIONSHIP_LABELS[key]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select name="status" defaultValue={person.status} className={input}>
              {PERSON_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Email">
          <input name="email" type="email" defaultValue={person.email ?? ""} className={input} />
        </Field>
        <Field label="LinkedIn">
          <input name="linkedinUrl" defaultValue={person.linkedinUrl ?? ""} placeholder="https://linkedin.com/in/..." className={input} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="Next step">
            <input name="nextStep" defaultValue={person.nextStep ?? ""} className={input} />
          </Field>
          <Field label="Next step date">
            <input name="nextStepDate" type="date" defaultValue={person.nextStepDate} className={input} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea name="notes" rows={5} defaultValue={person.notes ?? ""} className={input} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} className={primary}>
            {pending ? "Saving..." : "Save"}
          </button>
          {person.linkedinUrl ? (
            <a href={person.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
              Open LinkedIn
            </a>
          ) : null}
          {message ? (
            <p role="status" className={message === "Saved" ? "text-ink" : "text-accent-warm"}>
              {message}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}

// Shown when the name is empty, a URL or a LinkedIn handle. Nothing changes
// until "Use this" is clicked.
function NameHint({ personId, suggestion }: { personId: string; suggestion: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function use() {
    if (!suggestion) return;
    setPending(true);
    setError(null);
    try {
      await renameContact(personId, suggestion);
      router.refresh();
    } catch (caught) {
      setError(errorText(caught, "Couldn't rename this contact."));
    } finally {
      setPending(false);
    }
  }
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-accent-warm/40 bg-accent-warm/10 px-3 py-2 text-accent-warm">
      <span className="font-semibold">Add a real name</span>
      {suggestion ? (
        <>
          <span className="text-ink-muted">Suggestion:</span>
          <span className="text-ink">{suggestion}</span>
          <button type="button" className={small} disabled={pending} onClick={() => void use()}>
            {pending ? "Saving..." : "Use this"}
          </button>
        </>
      ) : (
        <span className="text-ink-muted">Type it in the Name field and save.</span>
      )}
      {error ? <span className="w-full">{error}</span> : null}
    </div>
  );
}

function CompanyPicker({ person, companies }: { person: Person; companies: CompanyRef[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return companies.slice(0, 8);
    return companies.filter((company) => words.every((word) => company.name.toLowerCase().includes(word))).slice(0, 8);
  }, [companies, query]);
  const exact = companies.some((company) => company.name.trim().toLowerCase() === query.trim().toLowerCase());

  async function run(task: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await task();
      setEditing(false);
      setQuery("");
      router.refresh();
    } catch (caught) {
      setError(errorText(caught, "Couldn't change the company."));
    } finally {
      setPending(false);
    }
  }

  const cardsHref = person.companyCardIds.length ? `/?ids=${person.companyCardIds.join(",")}` : null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-ink-muted">Company</span>
      {!editing ? (
        <div className="flex flex-wrap items-center gap-2">
          {person.companyName ? (
            cardsHref ? (
              <Link href={cardsHref} className="font-semibold text-accent hover:underline">
                {person.companyName}
                <span className="font-normal text-ink-muted">
                  {" "}
                  · {person.companyCardIds.length} {person.companyCardIds.length === 1 ? "card" : "cards"}
                </span>
              </Link>
            ) : (
              <span className="font-semibold">{person.companyName}</span>
            )
          ) : (
            <span className="text-ink-muted">No company yet</span>
          )}
          <button type="button" className={small} onClick={() => setEditing(true)}>
            {person.companyName ? "Change" : "Choose"}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-lg border border-line p-2">
          <input
            className={input}
            value={query}
            autoFocus
            placeholder="Search companies"
            aria-label="Search companies"
            onChange={(event) => setQuery(event.target.value)}
          />
          <ul className="flex max-h-56 flex-col overflow-y-auto" role="listbox" aria-label="Companies">
            {matches.map((company) => (
              <li key={company.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={company.id === person.companyId}
                  disabled={pending}
                  className="w-full cursor-pointer rounded-md px-2 py-1.5 text-left hover:bg-divider"
                  onClick={() => void run(() => setContactCompany(person.id, company.id))}
                >
                  {company.name}
                </button>
              </li>
            ))}
            {!matches.length ? <li className="px-2 py-1.5 text-ink-muted">No company matches.</li> : null}
          </ul>
          <div className="flex flex-wrap gap-2">
            {query.trim() && !exact ? (
              <button type="button" className={small} disabled={pending} onClick={() => void run(() => newContactCompany(person.id, query))}>
                New company: {query.trim()}
              </button>
            ) : null}
            {person.companyId ? (
              <button type="button" className={small} disabled={pending} onClick={() => void run(() => setContactCompany(person.id, null))}>
                No company
              </button>
            ) : null}
            <button type="button" className="cursor-pointer text-xs text-ink-muted" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {!person.companyId && person.companySuggestion && !editing ? (
        // A suggestion only. Nothing is saved until "Use" is clicked.
        <div className="flex flex-wrap items-center gap-2 text-ink-muted">
          <span>
            Suggested from their cards: <span className="text-ink-muted/80">{person.companySuggestion.name}</span>
          </span>
          <button
            type="button"
            className={small}
            disabled={pending}
            onClick={() => void run(() => setContactCompany(person.id, person.companySuggestion?.id ?? null))}
          >
            Use {person.companySuggestion.name}
          </button>
        </div>
      ) : null}
      {error ? <p className="text-accent-warm">{error}</p> : null}
    </div>
  );
}

function Cards({ personId, links, cards }: { personId: string; links: LinkRow[]; cards: { id: string; name: string; pipeline: string }[] }) {
  const router = useRouter();
  const [recordId, setRecordId] = useState("");
  const [role, setRole] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(task: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await task();
      setRecordId("");
      setRole("");
      router.refresh();
    } catch (caught) {
      setError(errorText(caught, "Couldn't change the cards."));
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-card p-4 text-sm" aria-labelledby="person-cards">
      <h2 id="person-cards" className="font-semibold">
        Cards ({links.length})
      </h2>
      {links.length === 0 ? <p className="text-ink-muted">Not on a card yet.</p> : null}
      <ul className="flex flex-col gap-2">
        {links.map((link) => (
          <li key={link.id} className="flex items-start justify-between gap-2 rounded-lg border border-line px-3 py-2">
            <div className="min-w-0">
              <Link href={`/?ids=${link.record.id}`} className="font-semibold text-ink hover:text-accent">
                {link.record.name}
              </Link>
              {link.role ? <span className="ml-2 rounded-full bg-divider px-2 py-0.5 text-xs">{link.role}</span> : null}
              <p className="text-ink-muted">
                {[link.record.pipeline, link.record.stage].filter(Boolean).join(" · ")}
                {link.outreachLabel ? ` · Outreach ${link.outreachLabel}` : ""}
              </p>
            </div>
            <button
              type="button"
              disabled={pending}
              className="shrink-0 cursor-pointer text-xs font-semibold text-ink-muted hover:text-accent-warm"
              onClick={() => run(() => unlinkPersonFromCard({ linkId: link.id, recordId: link.record.id, personId }))}
              aria-label={`Unlink from ${link.record.name}`}
            >
              Unlink
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <p className="font-semibold">Link to a card</p>
        <select className={input} value={recordId} onChange={(event) => setRecordId(event.target.value)} aria-label="Card to link">
          <option value="">Choose a card</option>
          {cards.map((card) => (
            <option key={card.id} value={card.id}>
              {card.name} ({card.pipeline})
            </option>
          ))}
        </select>
        <select className={input} value={role} onChange={(event) => setRole(event.target.value)} aria-label="Role at this company">
          <option value="">Role at this company</option>
          {CONTACT_ROLES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`${button} self-start`}
          disabled={pending || !recordId}
          onClick={() => run(() => linkPersonToCard({ personId, recordId, role }))}
        >
          Link
        </button>
        {error ? <p className="text-accent-warm">{error}</p> : null}
      </div>
    </section>
  );
}

function History({ items, lastTouch }: { items: HistoryRow[]; lastTouch: string | null }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-line bg-card p-4 text-sm" aria-labelledby="person-history">
      <h2 id="person-history" className="font-semibold">
        Touch history
      </h2>
      <p className="text-ink-muted">{lastTouch ? `Last touch ${lastTouch}` : "No touches yet."}</p>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.id} className="flex gap-3">
            <span className="w-14 shrink-0 text-ink-muted">{item.dateLabel}</span>
            <span>
              {item.summary}
              <span className="text-ink-muted"> · {item.card}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-ink-muted">{label}</span>
      {children}
    </label>
  );
}
