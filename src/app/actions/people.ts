"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { torontoNoon } from "@/lib/dates";
import { PERSON_STATUSES, RELATIONSHIPS } from "@/lib/people";
import {
  acceptPersonSuggestion,
  createPerson,
  dismissPersonSuggestion,
  linkPerson,
  peopleOnCard,
  personOptions,
  renamePerson,
  setPersonCompany,
  setPersonNewCompany,
  setPersonStatus,
  suggestPeopleFromCards,
  unlinkPerson,
  updatePerson,
} from "@/lib/people-store";

const personSchema = z.object({
  name: z.string().trim().min(1, "Add a name.").max(120),
  title: z.string().trim().max(160).optional(),
  company: z.string().trim().max(160).optional(),
  email: z.string().trim().max(200).optional(),
  linkedinUrl: z.string().trim().max(300).optional(),
  relationship: z.enum(RELATIONSHIPS).optional(),
  status: z.enum(PERSON_STATUSES).optional(),
  notes: z.string().trim().max(5000).optional(),
  nextStep: z.string().trim().max(200).optional(),
  nextStepDate: z.string().trim().max(10).optional(),
});

function refresh(personId?: string) {
  revalidatePath("/contacts");
  if (personId) revalidatePath(`/contacts/${personId}`);
  revalidatePath("/");
}

export async function savePerson(id: string, input: z.input<typeof personSchema>): Promise<void> {
  const data = personSchema.parse(input);
  await updatePerson(id, { ...data, nextStepDate: data.nextStepDate ? torontoNoon(data.nextStepDate) : null });
  refresh(id);
}

export async function addPerson(input: z.input<typeof personSchema> & { recordId?: string; role?: string }): Promise<string> {
  const data = personSchema.parse(input);
  const id = await createPerson({ ...data, nextStepDate: data.nextStepDate ? torontoNoon(data.nextStepDate) : null, source: "manual" });
  if (input.recordId) await linkPerson({ personId: id, recordId: input.recordId, role: input.role ?? null });
  refresh(id);
  return id;
}

export async function linkPersonToCard(input: { personId: string; recordId: string; role?: string }) {
  await linkPerson({ personId: input.personId, recordId: input.recordId, role: input.role ?? null });
  refresh(input.personId);
  return peopleOnCard(input.recordId);
}

export async function unlinkPersonFromCard(input: { linkId: string; recordId: string; personId?: string }) {
  await unlinkPerson(input.linkId);
  refresh(input.personId);
  return peopleOnCard(input.recordId);
}

export async function changePersonStatus(id: string, status: string): Promise<void> {
  await setPersonStatus(id, status);
  refresh(id);
}

export async function loadPersonOptions() {
  return personOptions();
}

export async function loadCardPeople(recordId: string) {
  return peopleOnCard(recordId);
}

export async function findPeopleInCards(): Promise<number> {
  const added = await suggestPeopleFromCards();
  revalidatePath("/contacts");
  return added;
}

export async function acceptPeopleSuggestion(id: string, input: { name: string; relationship: string }): Promise<string> {
  const personId = await acceptPersonSuggestion(id, input);
  refresh(personId);
  return personId;
}

export async function dismissPeopleSuggestion(id: string): Promise<void> {
  await dismissPersonSuggestion(id);
  revalidatePath("/contacts");
}

export async function setContactCompany(personId: string, companyId: string | null) {
  const company = await setPersonCompany(personId, companyId);
  refresh(personId);
  return company;
}

export async function newContactCompany(personId: string, name: string) {
  const company = await setPersonNewCompany(personId, z.string().trim().min(1, "Add a company name.").max(160).parse(name));
  refresh(personId);
  return company;
}

export async function renameContact(personId: string, name: string): Promise<string> {
  const saved = await renamePerson(personId, z.string().trim().min(1, "Add a name.").max(120).parse(name));
  refresh(personId);
  return saved;
}
