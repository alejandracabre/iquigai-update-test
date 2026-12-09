import type { DraftType } from "@/lib/draft-types";

const VOICE = "Short, warm, direct. 3 to 6 sentences. Same language as the last message. No em dashes.";

// Prompt for a new draft of one type. The AI writes it and calls save_draft;
// nothing is sent. CVs and cover letters use the Master CV only.
export function draftHandoff(type: DraftType, input: { recordId: string; company: string; role?: string | null; contact?: string | null }): string {
  const id = input.recordId.trim();
  const company = input.company.trim() || "this company";
  const role = input.role?.trim() ? `the ${input.role.trim()} role at ${company}` : company;
  const to = input.contact?.trim() ? `${input.contact.trim()} at ${company}` : `the right person at ${company}`;
  const card = `Read get_record with record_id ${id} first.`;
  const save = (kind: string) => `Call save_draft with record_id ${id}, kind "${kind}", and the text. Do not send it.`;
  const cvRules =
    "Read get_anti_cv for the Master CV and use only facts from it. Do not invent anything. Mark every missing fact as [confirm: what is missing]. Never paste or attach the Master CV itself.";
  switch (type) {
    case "tailored_cv":
      return `Write a tailored CV for ${role}. ${card} ${cvRules} ${save("cv")}`;
    case "cover_letter":
      return `Write a cover letter for ${role}. ${card} ${cvRules} ${save("cover letter")}`;
    case "proposal":
      return `Write a short proposal for ${company}. ${card} Use the scope and notes on the card. Do not invent facts. Mark anything unsure as [confirm: what is missing]. ${save("proposal")}`;
    case "email_first_touch":
      return `Write a first touch email to ${to}. ${card} ${VOICE} ${save("first touch")}`;
    case "email_follow_up":
      return `Write a follow-up email to ${to}. ${card} ${VOICE} ${save("follow-up")}`;
    case "linkedin_message":
      return `Write a LinkedIn message to ${to}, under 300 characters. ${card} ${VOICE} ${save("linkedin message")}`;
    case "thank_you":
      return `Write a thank you note to ${to}. ${card} ${VOICE} ${save("thank you")}`;
  }
}

export function handoffPrompt(kind: string, input: { recordId?: string; company?: string; ids?: string[] }): string {
  const company = input.company?.trim() || "this company";
  const id = input.recordId?.trim() || "";
  const ids = (input.ids ?? []).filter(Boolean);
  if (kind === "enrich") {
    const list = ids.length ? ` Record ids: ${ids.join(", ")}.` : id ? ` Record id: ${id}.` : "";
    return `Call get_record or list_missing_fields for ${company}. Research only the fields listed as missing. Save those with enrich_record. Do not look up a field that already has a value.${list}`;
  }
  if (kind === "match") {
    return `Read get_anti_cv and the job post for ${company}. Call set_match_score with record_id ${id}, a score from 0 to 100, and short reasons. Do not invent facts.`;
  }
  if (kind === "lead") {
    return `Read get_lead_preferences. Score ${company} as a lead and call set_lead_score with record_id ${id}, a score from 0 to 100, a verdict of good or bad, and the reasons.`;
  }
  if (kind === "rescore") {
    return "Read get_lead_preferences. For each Lead card, call set_lead_score with a score from 0 to 100, a verdict of good or bad, and the reasons.";
  }
  if (kind === "roles") {
    return `Find open product manager roles at ${company}. Add each one with add_role on record_id ${id}.`;
  }
  if (kind === "first touch" || kind === "follow-up" || kind === "cover letter") {
    return `Write a ${kind} for ${company}. Call save_draft with record_id ${id}, kind "${kind}", and the text. Do not send it.`;
  }
  return `Write a ${kind} for ${company}. Do not send it.`;
}
