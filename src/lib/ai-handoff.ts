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
