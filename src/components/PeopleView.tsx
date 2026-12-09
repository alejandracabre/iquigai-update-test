"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { acceptPeopleSuggestion, addPerson, dismissPeopleSuggestion, findPeopleInCards } from "@/app/actions/people";
import { errorText } from "@/lib/error-text";
import { RELATIONSHIPS, RELATIONSHIP_LABELS, type Relationship } from "@/lib/people";

type Person = {
  id: string;
  name: string;
  title: string | null;
  company: string | null;
  email: string | null;
  linkedinUrl: string | null;
  relationship: Relationship;
  status: string;
  lastTouchLabel: string | null;
  nextStep: string | null;
  nextStepDateLabel: string | null;
  pipelines: string[];
  cards: { id: string; name: string }[];
  needsName: boolean;
};

type Suggestion = {
  id: string;
  name: string;
  relationship: Relationship;
  role: string;
  field: string;
  recordId: string;
  card: string;
  existingPersonId: string | null;
};

const input = "rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink";
const button = "cursor-pointer rounded-lg border border-line px-3 py-2 text-sm font-semibold text-accent disabled:opacity-60";
const primary = "cursor-pointer rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60";

export function PeopleView({ people, suggestions, pipelines }: { people: Person[]; suggestions: Suggestion[]; pipelines: { key: string; label: string }[] }) {
  const [query, setQuery] = useState("");
  const [relationship, setRelationship] = useState("all");
  const [pipeline, setPipeline] = useState("all");
  const [needsName, setNeedsName] = useState(false);
  const needsNameCount = people.filter((person) => person.needsName).length;
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return people.filter((person) => {
      if (relationship !== "all" && person.relationship !== relationship) return false;
      if (pipeline !== "all" && !person.pipelines.includes(pipeline)) return false;
      if (needsName && !person.needsName) return false;
      if (!words.length) return true;
      const text = [person.name, person.title, person.company, person.email, ...person.cards.map((card) => card.name)].filter(Boolean).join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [people, query, relationship, pipeline, needsName]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">Contacts</h1>
        <AddPerson />
      </div>
      <Suggestions items={suggestions} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="flex-1">
          <span className="sr-only">Search contacts</span>
          <input className={`${input} w-full`} type="search" placeholder="Search name, title, company, email" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="flex gap-2">
          <label className="flex-1 sm:flex-none">
            <span className="sr-only">Relationship</span>
            <select className={`${input} w-full`} value={relationship} onChange={(event) => setRelationship(event.target.value)}>
              <option value="all">All relationships</option>
              {RELATIONSHIPS.map((key) => (
                <option key={key} value={key}>
                  {RELATIONSHIP_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
          {pipelines.length ? (
            <label className="flex-1 sm:flex-none">
              <span className="sr-only">Pipeline</span>
              <select className={`${input} w-full`} value={pipeline} onChange={(event) => setPipeline(event.target.value)}>
                <option value="all">All pipelines</option>
                {pipelines.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <button
            type="button"
            aria-pressed={needsName}
            className={`shrink-0 cursor-pointer whitespace-nowrap rounded-lg border px-3 py-2 text-sm ${needsName ? "border-accent-warm bg-accent-warm/10 font-semibold text-accent-warm" : "border-line bg-card text-ink"}`}
            onClick={() => setNeedsName((value) => !value)}
          >
            Needs a name {needsNameCount ? `(${needsNameCount})` : ""}
          </button>
        </div>
      </div>
      <p className="text-sm text-ink-muted">
        {shown.length === people.length ? `${people.length} contacts` : `${shown.length} of ${people.length} contacts`}
      </p>
      {shown.length === 0 ? <p className="rounded-lg border border-line bg-card px-4 py-6 text-center text-sm text-ink-muted">No one matches.</p> : null}
      <ul className="flex flex-col gap-2 md:hidden">
        {shown.map((person) => (
          <li key={person.id} className="rounded-lg border border-line bg-card px-3 py-3 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Link href={`/contacts/${person.id}`} className="break-all font-semibold text-ink hover:text-accent">
                  {person.name}
                </Link>
                {person.needsName ? <span className="ml-2 rounded-full bg-accent-warm/15 px-2 py-0.5 text-xs font-normal text-accent-warm">Needs a name</span> : null}
                <p className="text-ink-muted">{[person.title, person.company].filter(Boolean).join(" at ") || "No title yet"}</p>
              </div>
              <span className="shrink-0 rounded-full bg-divider px-2 py-0.5 text-xs">{RELATIONSHIP_LABELS[person.relationship]}</span>
            </div>
            <p className="mt-2 text-ink-muted">
              {person.status}
              {person.lastTouchLabel ? ` · Last touch ${person.lastTouchLabel}` : ""}
            </p>
            {person.nextStep ? (
              <p className="text-ink-muted">
                Next: {person.nextStep}
                {person.nextStepDateLabel ? ` · ${person.nextStepDateLabel}` : ""}
              </p>
            ) : null}
            <Contact person={person} />
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-lg border border-line bg-card md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              {["Name", "Title", "Company", "Relationship", "Email", "LinkedIn", "Last touch", "Next step", "Status"].map((heading) => (
                <th key={heading} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((person) => (
              <tr key={person.id} className="border-b border-line last:border-0">
                <td className="whitespace-nowrap px-3 py-2">
                  <Link href={`/contacts/${person.id}`} className="font-semibold text-ink hover:text-accent">
                    {person.name}
                  </Link>
                  {person.needsName ? <span className="ml-2 rounded-full bg-accent-warm/15 px-2 py-0.5 text-xs font-normal text-accent-warm">Needs a name</span> : null}
                </td>
                <td className="px-3 py-2 text-ink-muted">{person.title ?? ""}</td>
                <td className="px-3 py-2">{person.company ?? ""}</td>
                <td className="whitespace-nowrap px-3 py-2">{RELATIONSHIP_LABELS[person.relationship]}</td>
                <td className="px-3 py-2">
                  {person.email ? (
                    <a href={`mailto:${person.email}`} className="text-accent hover:underline">
                      {person.email}
                    </a>
                  ) : null}
                </td>
                <td className="px-3 py-2">
                  {person.linkedinUrl ? (
                    <a href={person.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                      Profile
                    </a>
                  ) : null}
                </td>
                <td className="whitespace-nowrap px-3 py-2">{person.lastTouchLabel ?? ""}</td>
                <td className="px-3 py-2">
                  {person.nextStep ?? ""}
                  {person.nextStepDateLabel ? <span className="text-ink-muted"> · {person.nextStepDateLabel}</span> : null}
                </td>
                <td className="whitespace-nowrap px-3 py-2">{person.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Contact({ person }: { person: Person }) {
  if (!person.email && !person.linkedinUrl) return null;
  return (
    <p className="mt-2 flex flex-wrap gap-3">
      {person.email ? (
        <a href={`mailto:${person.email}`} className="text-accent hover:underline">
          {person.email}
        </a>
      ) : null}
      {person.linkedinUrl ? (
        <a href={person.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
          LinkedIn
        </a>
      ) : null}
    </p>
  );
}

function AddPerson() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(form: FormData) {
    setPending(true);
    setError(null);
    try {
      const id = await addPerson({
        name: String(form.get("name") ?? ""),
        title: String(form.get("title") ?? ""),
        company: String(form.get("company") ?? ""),
        email: String(form.get("email") ?? ""),
        linkedinUrl: String(form.get("linkedinUrl") ?? ""),
        relationship: String(form.get("relationship") ?? "other") as Relationship,
      });
      router.push(`/contacts/${id}`);
    } catch (caught) {
      setError(errorText(caught, "Couldn't add that contact."));
      setPending(false);
    }
  }
  if (!open) {
    return (
      <button type="button" className={primary} onClick={() => setOpen(true)}>
        Add a contact
      </button>
    );
  }
  return (
    <form action={submit} className="flex w-full flex-col gap-2 rounded-lg border border-line bg-card p-3 text-sm">
      <div className="grid gap-2 sm:grid-cols-2">
        <input name="name" required placeholder="Name" aria-label="Name" className={input} />
        <input name="title" placeholder="Title" aria-label="Title" className={input} />
        <input name="company" placeholder="Company" aria-label="Company" className={input} />
        <input name="email" type="email" placeholder="Email" aria-label="Email" className={input} />
        <input name="linkedinUrl" placeholder="LinkedIn profile URL" aria-label="LinkedIn profile URL" className={input} />
        <select name="relationship" defaultValue="other" aria-label="Relationship" className={input}>
          {RELATIONSHIPS.map((key) => (
            <option key={key} value={key}>
              {RELATIONSHIP_LABELS[key]}
            </option>
          ))}
        </select>
      </div>
      {error ? <p className="text-accent-warm">{error}</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={primary}>
          {pending ? "Adding..." : "Add"}
        </button>
        <button type="button" className={button} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Suggestions({ items }: { items: Suggestion[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  async function find() {
    setPending(true);
    setMessage(null);
    try {
      const added = await findPeopleInCards();
      setMessage(added ? `Found ${added} ${added === 1 ? "name" : "names"} to check.` : "No new names on your cards.");
      router.refresh();
    } catch (caught) {
      setMessage(errorText(caught, "Couldn't look through your cards."));
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-line bg-card p-3 text-sm" aria-labelledby="people-suggestions">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="people-suggestions" className="font-semibold">
          Suggested from your cards {items.length ? `(${items.length})` : ""}
        </h2>
        <button type="button" className={button} disabled={pending} onClick={find}>
          {pending ? "Looking..." : "Find contacts in cards"}
        </button>
      </div>
      <p className="text-ink-muted">Names in the hiring manager and interviewer fields. Nothing is added until you accept.</p>
      {message ? <p role="status">{message}</p> : null}
      {items.length ? (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <SuggestionRow key={item.id} item={item} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function SuggestionRow({ item }: { item: Suggestion }) {
  const router = useRouter();
  const [name, setName] = useState(item.name);
  const [relationship, setRelationship] = useState<string>(item.relationship);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: "accept" | "dismiss") {
    setPending(true);
    setError(null);
    try {
      if (action === "accept") await acceptPeopleSuggestion(item.id, { name, relationship });
      else await dismissPeopleSuggestion(item.id);
      router.refresh();
    } catch (caught) {
      setError(errorText(caught, "Couldn't save that."));
      setPending(false);
    }
  }
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line px-3 py-2 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-ink-muted">
          {item.field} on{" "}
          <Link href={`/?ids=${item.recordId}`} className="text-accent hover:underline">
            {item.card}
          </Link>
          {item.existingPersonId ? " · already in Contacts, accepting links them" : ""}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input className={`${input} sm:w-56`} value={name} onChange={(event) => setName(event.target.value)} aria-label={`Name for ${item.name}`} />
          <select className={input} value={relationship} onChange={(event) => setRelationship(event.target.value)} aria-label={`Relationship for ${item.name}`}>
            {RELATIONSHIPS.map((key) => (
              <option key={key} value={key}>
                {RELATIONSHIP_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
        {error ? <p className="text-accent-warm">{error}</p> : null}
      </div>
      <div className="flex gap-2">
        <button type="button" className={primary} disabled={pending} onClick={() => run("accept")}>
          Accept
        </button>
        <button type="button" className={button} disabled={pending} onClick={() => run("dismiss")}>
          Dismiss
        </button>
      </div>
    </li>
  );
}
