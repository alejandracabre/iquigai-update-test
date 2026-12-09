"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { addPerson, linkPersonToCard, loadCardPeople, loadPersonOptions, unlinkPersonFromCard } from "@/app/actions/people";
import { EMPTY_TEXT } from "@/lib/drawer-empty";
import { errorText } from "@/lib/error-text";
import { contactRoleChoices, CONTACT_ROLES, suggestRole } from "@/lib/contact-roles";
import { RELATIONSHIPS, RELATIONSHIP_LABELS, type Relationship } from "@/lib/people";

export type CardPerson = {
  linkId: string;
  id: string;
  name: string;
  title: string | null;
  role: string | null;
  relationship: string;
  status: string;
  linkedinUrl: string | null;
  email?: string | null;
};

function details(person: CardPerson) {
  const parts = [person.title, person.status].filter((part): part is string => Boolean(part));
  return parts.filter((part, index) => parts.findIndex((other) => other.toLowerCase() === part.toLowerCase()) === index).join(" · ");
}

const input = "w-full rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink";
const button = "cursor-pointer rounded-lg border border-line px-3 py-2 text-sm font-semibold text-accent disabled:opacity-60";

export function CardPeople({ recordId, initial, onChange }: { recordId: string; initial: CardPerson[] | null; onChange?: (people: CardPerson[]) => void }) {
  const [people, setPeople] = useState<CardPerson[] | null>(initial);
  const [mode, setMode] = useState<"none" | "link" | "new">("none");
  const [options, setOptions] = useState<{ id: string; name: string; company: string | null; title: string | null }[]>([]);
  const [personId, setPersonId] = useState("");
  const [role, setRole] = useState("");
  // True while the role in the link form is the grey suggestion from the title.
  const [roleSuggested, setRoleSuggested] = useState(false);
  const [name, setName] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [relationship, setRelationship] = useState<Relationship>("other");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [seen, setSeen] = useState(initial);
  if (initial !== seen) {
    setSeen(initial);
    setPeople(initial);
  }

  useEffect(() => {
    if (mode !== "link" || options.length) return;
    void loadPersonOptions().then(setOptions).catch(() => setOptions([]));
  }, [mode, options.length]);

  function reset() {
    setMode("none");
    setPersonId("");
    setRole("");
    setRoleSuggested(false);
    setName("");
    setLinkedin("");
    setRelationship("other");
  }

  async function run(task: () => Promise<CardPerson[]>) {
    setPending(true);
    setError(null);
    try {
      const next = await task();
      setPeople(next);
      onChange?.(next);
      reset();
    } catch (caught) {
      setError(errorText(caught, "Couldn't change the contacts on this card."));
    } finally {
      setPending(false);
    }
  }

  const linked = new Set((people ?? []).map((person) => person.id));
  return (
    <div className="flex flex-col gap-2 text-sm">
      {people === null ? <p className="text-ink-muted">{EMPTY_TEXT.contactsLoading}</p> : null}
      {people && people.length === 0 ? <p className="text-ink-muted">{EMPTY_TEXT.contacts}</p> : null}
      <ul className="flex flex-col gap-2">
        {people?.map((person) => (
          <li key={person.linkId} className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Link href={`/contacts/${person.id}`} className="font-semibold text-ink hover:text-accent">
                {person.name}
              </Link>
              {details(person) ? <span className="text-ink-muted"> · {details(person)}</span> : null}
              {person.linkedinUrl ? (
                <a href={person.linkedinUrl} target="_blank" rel="noopener noreferrer" className="ml-2 text-accent hover:underline">
                  LinkedIn
                </a>
              ) : null}
              <LinkedRole person={person} pending={pending} onSet={(next) => void run(() => linkPersonToCard({ personId: person.id, recordId, role: next }))} />
            </div>
            <button
              type="button"
              disabled={pending}
              className="shrink-0 cursor-pointer text-xs font-semibold text-ink-muted hover:text-accent-warm"
              aria-label={`Unlink ${person.name}`}
              onClick={() => run(() => unlinkPersonFromCard({ linkId: person.linkId, recordId, personId: person.id }))}
            >
              Unlink
            </button>
          </li>
        ))}
      </ul>
      {mode === "none" ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => setMode("link")}>
            Link a contact
          </button>
          <button type="button" className={button} onClick={() => setMode("new")}>
            New contact
          </button>
        </div>
      ) : null}
      {mode === "link" ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line p-2">
          <select
            className={input}
            value={personId}
            onChange={(event) => {
              const id = event.target.value;
              setPersonId(id);
              // Preselect the role the title suggests, in grey, unless one was chosen.
              if (!role || roleSuggested) {
                const suggested = suggestRole(options.find((option) => option.id === id)?.title);
                setRole(suggested ?? "");
                setRoleSuggested(Boolean(suggested));
              }
            }}
            aria-label="Contact to link"
          >
            <option value="">Choose a contact</option>
            {options
              .filter((option) => !linked.has(option.id))
              .map((option) => (
                <option key={option.id} value={option.id}>
                  {option.company ? `${option.name} (${option.company})` : option.name}
                </option>
              ))}
          </select>
          <RoleSelect
            value={role}
            suggested={roleSuggested}
            onChange={(next) => {
              setRole(next);
              setRoleSuggested(false);
            }}
          />
          {roleSuggested ? <p className="text-xs text-ink-muted">Suggested from their title. Change it if it is wrong.</p> : null}
          <div className="flex gap-2">
            <button type="button" className={button} disabled={pending || !personId} onClick={() => run(() => linkPersonToCard({ personId, recordId, role }))}>
              Link
            </button>
            <button type="button" className="cursor-pointer px-2 text-sm text-ink-muted" onClick={reset}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {mode === "new" ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line p-2">
          <input className={input} value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" aria-label="Name" />
          <input className={input} value={linkedin} onChange={(event) => setLinkedin(event.target.value)} placeholder="LinkedIn profile URL (optional)" aria-label="LinkedIn profile URL" />
          <select className={input} value={relationship} onChange={(event) => setRelationship(event.target.value as Relationship)} aria-label="Relationship">
            {RELATIONSHIPS.map((key) => (
              <option key={key} value={key}>
                {RELATIONSHIP_LABELS[key]}
              </option>
            ))}
          </select>
          <RoleSelect value={role} onChange={setRole} />
          <div className="flex gap-2">
            <button
              type="button"
              className={button}
              disabled={pending || !name.trim()}
              onClick={() =>
                run(async () => {
                  await addPerson({ name, linkedinUrl: linkedin, relationship, recordId, role });
                  return loadCardPeople(recordId);
                })
              }
            >
              Add
            </button>
            <button type="button" className="cursor-pointer px-2 text-sm text-ink-muted" onClick={reset}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {error ? <p className="text-accent-warm">{error}</p> : null}
    </div>
  );
}

// The role of a linked contact. With no role set, the title's suggestion is
// preselected in grey with a check to confirm. A set role is never changed
// on its own.
function LinkedRole({ person, pending, onSet }: { person: CardPerson; pending: boolean; onSet: (role: string) => void }) {
  const suggested = person.role ? null : suggestRole(person.title);
  const [value, setValue] = useState(person.role ?? suggested ?? "");
  const [seenRole, setSeenRole] = useState(person.role);
  if (person.role !== seenRole) {
    setSeenRole(person.role);
    setValue(person.role ?? suggested ?? "");
  }
  const unconfirmed = !person.role && Boolean(value);
  return (
    <span className="mt-1 flex items-center gap-1">
      <select
        aria-label={`Role of ${person.name} on this card`}
        className={`block cursor-pointer rounded-md border border-line bg-card px-1.5 py-0.5 text-xs ${unconfirmed ? "text-ink-muted italic" : "text-ink"}`}
        value={value}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value;
          setValue(next);
          if (next && person.role) onSet(next);
        }}
      >
        {person.role ? null : <option value="">Role at this company</option>}
        {contactRoleChoices(person.role).map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>
      {unconfirmed ? (
        <button
          type="button"
          disabled={pending}
          aria-label={`Confirm ${value} as the role of ${person.name}`}
          title={suggested === value ? "Suggested from their title. Click to confirm." : "Click to save"}
          className="cursor-pointer rounded-md border border-line px-1.5 py-0.5 text-xs text-accent"
          onClick={() => onSet(value)}
        >
          ✓
        </button>
      ) : null}
    </span>
  );
}

function RoleSelect({ value, suggested = false, onChange }: { value: string; suggested?: boolean; onChange: (value: string) => void }) {
  return (
    <select className={suggested ? input.replace(" text-ink", " italic text-ink-muted") : input} value={value} onChange={(event) => onChange(event.target.value)} aria-label="Role at this company">
      <option value="">Role at this company</option>
      {CONTACT_ROLES.map((item) => (
        <option key={item} value={item}>
          {item}
        </option>
      ))}
    </select>
  );
}
