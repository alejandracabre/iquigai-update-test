import { CLOSE_OUTCOMES } from "@/lib/card-journey";
import { INTERVIEW_ROUND_TYPES, STAGES, TOUCH_CHANNELS, type Pipeline } from "@/lib/constants";
import { PREVIEW_READ_ONLY, previewReadOnly } from "@/lib/database-host";
import { scrubMcpResult } from "@/lib/mcp-auth";
import { ENRICH_INPUTS } from "@/lib/mcp-fill";
import { SAVE_DRAFT_KINDS } from "@/lib/draft-types";
import { PERSON_STATUSES, RELATIONSHIPS, personStatus } from "@/lib/people";

export const READ_TOOLS = [
  "search_records",
  "get_record",
  "list_missing_fields",
  "list_due",
  "list_suggestions",
  "get_metrics",
  "get_lead_preferences",
  "get_anti_cv",
  "search_people",
  "get_person",
] as const;

export const WRITE_TOOLS = [
  "create_record",
  "add_role",
  "update_stage",
  "update_journey",
  "log_touch",
  "set_next_step",
  "give_lead_feedback",
  "set_match_score",
  "undo_last_change",
  "create_gmail_draft",
  "add_interview_round",
  "accept_suggestion",
  "add_contact",
  "update_contact_status",
  "enrich_record",
  "save_draft",
  "set_lead_score",
  "link_person_to_card",
  "update_contact",
] as const;

export const MCP_TOOL_NAMES = [...READ_TOOLS, ...WRITE_TOOLS] as const;

export const ALLOWED_WRITE_TOOLS = [
  "log_touch",
  "set_next_step",
  "give_lead_feedback",
  "set_match_score",
  "undo_last_change",
  "add_contact",
  "update_contact_status",
  "enrich_record",
  "save_draft",
  "set_lead_score",
] as const;

export const CONTACT_STATUSES = PERSON_STATUSES;

export const WRITE_TOOL_LABELS: Record<(typeof WRITE_TOOLS)[number], string> = {
  log_touch: "Log a touch",
  set_next_step: "Set the next step",
  give_lead_feedback: "Lead feedback",
  create_record: "Create a card",
  add_role: "Add a role",
  update_stage: "Move a card",
  update_journey: "Change the journey",
  set_match_score: "Set the match score",
  undo_last_change: "Undo the last change",
  create_gmail_draft: "Gmail draft",
  add_interview_round: "Interview round",
  accept_suggestion: "Accept a suggestion",
  add_contact: "Add a contact",
  update_contact_status: "Contact status",
  enrich_record: "Save company research",
  save_draft: "Save a draft",
  set_lead_score: "Set the lead score",
  link_person_to_card: "Link a person to a card",
  update_contact: "Edit a contact",
};

export type ToolMode = "allow" | "ask";
export type McpAccess = "read" | "write";

export function toolModes(stored: string | null | undefined): Record<(typeof WRITE_TOOLS)[number], ToolMode> {
  let saved: Record<string, unknown> = {};
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) saved = parsed as Record<string, unknown>;
    } catch {
      saved = {};
    }
  }
  const modes = {} as Record<(typeof WRITE_TOOLS)[number], ToolMode>;
  for (const tool of WRITE_TOOLS) {
    if (tool === "undo_last_change") {
      modes[tool] = "allow";
      continue;
    }
    const value = saved[tool];
    if (value === "allow" || value === "ask") modes[tool] = value;
    else modes[tool] = (ALLOWED_WRITE_TOOLS as readonly string[]).includes(tool) ? "allow" : "ask";
  }
  return modes;
}
export type UpdateContactInput = {
  contactId: string;
  name: string | null;
  title: string | null;
  companyId: string | null;
  company: string | null;
  email: string | null;
  relationship: string | null;
};

export type ToolResult = { isError: boolean; data: unknown };

const READ_ONLY = "This connection is read only. Switch it to Read and write in Settings > AI connections.";

export type McpDeps = {
  searchRecords(query: string, pipeline: string | null): Promise<unknown>;
  getRecord(id: string): Promise<unknown>;
  listMissingFields(pipeline: "job" | "fractional", stage: string): Promise<unknown>;
  listDue(): Promise<unknown>;
  listSuggestions(): Promise<unknown>;
  getMetrics(): Promise<unknown>;
  getLeadPreferences(): Promise<unknown>;
  getAntiCv(): Promise<unknown>;
  searchPeople(input: { query: string; relationship: string | null; pipeline: string | null }): Promise<unknown>;
  getPerson(id: string): Promise<unknown>;
  linkPersonToCard(input: {
    recordId: string;
    personId: string | null;
    name: string | null;
    linkedinUrl: string | null;
    title: string | null;
    relationship: string | null;
    role: string | null;
  }): Promise<unknown>;
  instructions(): Promise<string>;
  createRecord(input: {
    pipeline: Pipeline;
    company: string;
    role: string | null;
    stage: string | null;
    link: string | null;
    notes: string | null;
    website: string | null;
    linkedin: string | null;
    forceNew: boolean;
  }): Promise<unknown>;
  addRole(input: { id: string; title: string; url: string }): Promise<unknown>;
  setMatchScore(input: { id: string; score: number; reasons: string[] }): Promise<unknown>;
  updateStage(input: { id: string; stage: string; step: string | null; closedReason: string | null; note: string | null }): Promise<unknown>;
  updateJourney(input: { id: string; step: string; action: "done" | "current" | "close"; date: string | null; outcome: string | null }): Promise<unknown>;
  logTouch(input: { id: string; channel: string; summary: string; date: string | null; direction: "in" | "out" | null }): Promise<unknown>;
  setNextStep(input: { id: string; nextStep: string; date: string | null }): Promise<unknown>;
  giveLeadFeedback(input: { id: string; verdict: "good" | "bad"; reasons: string[]; note: string }): Promise<unknown>;
  undoLastChange(): Promise<unknown>;
  saveGmailDraft(input: { recordId: string; to: string; subject: string; body: string }): Promise<unknown>;
  addInterviewRound(input: { recordId: string; round: string; date: string; interviewer: string }): Promise<unknown>;
  acceptSuggestion(input: { suggestionId: string }): Promise<unknown>;
  addContact(input: { recordId: string; linkedinUrl: string; name: string; position: string | null }): Promise<unknown>;
  updateContactStatus(input: { contactId: string; status: (typeof CONTACT_STATUSES)[number] }): Promise<unknown>;
  updateContact(input: UpdateContactInput): Promise<unknown>;
  enrichRecord(input: { id: string; fields: Record<string, string>; overwrite: boolean }): Promise<unknown>;
  saveDraft(input: { id: string; kind: string; text: string }): Promise<unknown>;
  setLeadScore(input: {
    id: string;
    score: number;
    verdict: "good" | "bad";
    reasons: string[];
    openQuestions: string[] | null;
    answers: { question: string; answer: string }[];
  }): Promise<unknown>;
  pipelineSettings(): Promise<{ job: string; fractional: string; secondEnabled: boolean }>;
};

type ToolSpec = {
  name: (typeof MCP_TOOL_NAMES)[number];
  description: string;
  inputSchema: Record<string, unknown>;
  write: boolean;
};

const stringProp = { type: "string" };
const optionalString = { type: "string" };

export const MCP_TOOLS: ToolSpec[] = [
  {
    name: "search_records",
    description: "Find cards by company, name, or role. Read only.",
    inputSchema: objectSchema({ query: stringProp, pipeline: { type: "string", enum: ["job", "fractional", "all"] } }, ["query"]),
    write: false,
  },
  {
    name: "get_record",
    description: "Open one card, including its journey steps and company fields. missing lists the empty ones. Read only.",
    inputSchema: objectSchema({ id: stringProp }, ["id"]),
    write: false,
  },
  {
    name: "list_missing_fields",
    description: "List cards in one pipeline and stage that still have empty company fields. Each card names those fields. Read only.",
    inputSchema: objectSchema(
      { pipeline: { type: "string", enum: ["job", "fractional"] }, stage: stringProp },
      ["pipeline", "stage"],
    ),
    write: false,
  },
  {
    name: "list_due",
    description: "List follow-ups that are due or overdue. Read only.",
    inputSchema: objectSchema({}, []),
    write: false,
  },
  {
    name: "list_suggestions",
    description: "List pending inbox suggestions. Read only.",
    inputSchema: objectSchema({}, []),
    write: false,
  },
  {
    name: "get_metrics",
    description: "Return pipeline counts and the main rates. Read only.",
    inputSchema: objectSchema({}, []),
    write: false,
  },
  {
    name: "get_lead_preferences",
    description: "Return the lead rules: titles, places, skip terms, and compensation. Read only.",
    inputSchema: objectSchema({}, []),
    write: false,
  },
  {
    name: "get_anti_cv",
    description: "Returns the Master CV from Settings: the complete CV with must-haves and deal breakers. Read only.",
    inputSchema: objectSchema({}, []),
    write: false,
  },
  {
    name: "search_people",
    description: "Find contacts by name, title, company, or email. Filter by relationship and pipeline. Returns linked cards, status, and last touch. Read only.",
    inputSchema: objectSchema(
      {
        query: optionalString,
        relationship: { type: "string", enum: [...RELATIONSHIPS, "all"] },
        pipeline: { type: "string", enum: ["job", "fractional", "all"] },
      },
      [],
    ),
    write: false,
  },
  {
    name: "get_person",
    description: "Read one contact: details, notes, company, every linked card, and their touch history. Read only.",
    inputSchema: objectSchema({ person_id: stringProp }, ["person_id"]),
    write: false,
  },
  {
    name: "create_record",
    description: "Add a card, or attach a role to the existing card when the company already exists. Needs Read and write. Does not send email.",
    inputSchema: objectSchema(
      {
        pipeline: { type: "string", enum: ["job", "fractional"] },
        company: stringProp,
        role: optionalString,
        stage: optionalString,
        link: optionalString,
        notes: optionalString,
        website: optionalString,
        linkedin: optionalString,
        force_new: { type: "boolean" },
      },
      ["pipeline", "company"],
    ),
    write: true,
  },
  {
    name: "add_role",
    description: "Add a role and its job post to a card. Needs Read and write.",
    inputSchema: objectSchema({ record_id: stringProp, title: stringProp, url: stringProp }, ["record_id", "title", "url"]),
    write: true,
  },
  {
    name: "update_stage",
    description: "Move a card to another stage. Needs Read and write. Does not send email.",
    inputSchema: objectSchema(
      { id: stringProp, stage: stringProp, step: optionalString, closedReason: optionalString, note: optionalString },
      ["id", "stage"],
    ),
    write: true,
  },
  {
    name: "update_journey",
    description: "Tick a journey step done, make a step the current one, or close at Decide. Needs Read and write. Does not send email.",
    inputSchema: objectSchema(
      {
        id: stringProp,
        step: stringProp,
        action: { type: "string", enum: ["done", "current", "close"] },
        date: optionalString,
        outcome: { type: "string", enum: [...CLOSE_OUTCOMES] },
      },
      ["id", "step", "action"],
    ),
    write: true,
  },
  {
    name: "log_touch",
    description: "Log a conversation on a card. Needs Read and write. Does not send email.",
    inputSchema: objectSchema(
      {
        id: stringProp,
        channel: { type: "string", enum: [...TOUCH_CHANNELS] },
        summary: stringProp,
        date: optionalString,
        direction: { type: "string", enum: ["in", "out"] },
      },
      ["id", "channel", "summary"],
    ),
    write: true,
  },
  {
    name: "set_next_step",
    description: "Set the next step and its date. Needs Read and write.",
    inputSchema: objectSchema({ id: stringProp, nextStep: stringProp, date: optionalString }, ["id", "nextStep"]),
    write: true,
  },
  {
    name: "give_lead_feedback",
    description: "Mark a Lead good or disqualify it. Needs Read and write. A bad verdict takes the card off the board.",
    inputSchema: objectSchema(
      {
        id: stringProp,
        verdict: { type: "string", enum: ["good", "bad"] },
        reasons: { type: "array", items: { type: "string" } },
        note: optionalString,
      },
      ["id", "verdict", "reasons"],
    ),
    write: true,
  },
  {
    name: "set_match_score",
    description: "Set the match score and the reasons on a card. Needs Read and write. Does not call the model.",
    inputSchema: objectSchema(
      {
        record_id: stringProp,
        score: { type: "integer", minimum: 0, maximum: 100 },
        reasons: { type: "array", items: { type: "string" } },
      },
      ["record_id", "score", "reasons"],
    ),
    write: true,
  },
  {
    name: "undo_last_change",
    description: "Undo the most recent write from this connection and say what was restored. Needs Read and write. Does not send email.",
    inputSchema: objectSchema({}, []),
    write: true,
  },
  {
    name: "create_gmail_draft",
    description: "Create a Gmail draft only. Never sends. Needs Read and write.",
    inputSchema: objectSchema({ record_id: stringProp, to: stringProp, subject: stringProp, body: stringProp }, ["record_id", "to", "subject", "body"]),
    write: true,
  },
  {
    name: "add_interview_round",
    description: "Add an interview round and a calendar event with no guests. Needs Read and write. Does not email anyone.",
    inputSchema: objectSchema(
      {
        record_id: stringProp,
        round: { type: "string", enum: [...INTERVIEW_ROUND_TYPES] },
        date: stringProp,
        interviewer: stringProp,
      },
      ["record_id", "round", "date", "interviewer"],
    ),
    write: true,
  },
  {
    name: "accept_suggestion",
    description: "Accept one pending inbox suggestion. Needs Read and write. Does not send email.",
    inputSchema: objectSchema({ suggestion_id: stringProp }, ["suggestion_id"]),
    write: true,
  },
  {
    name: "add_contact",
    description: "Add a contact from LinkedIn and link them to a card. A contact already saved keeps their other cards. Needs Read and write.",
    inputSchema: objectSchema(
      { record_id: stringProp, linkedin_url: stringProp, name: stringProp, position: optionalString },
      ["record_id", "linkedin_url", "name"],
    ),
    write: true,
  },
  {
    name: "update_contact_status",
    description: "Set a contact's status: Not contacted, Invite sent, Connected, Replied, or No answer. contact_id is the contact (person) id. Needs Read and write.",
    inputSchema: objectSchema(
      { contact_id: stringProp, status: { type: "string", enum: [...CONTACT_STATUSES] } },
      ["contact_id", "status"],
    ),
    write: true,
  },
  {
    name: "link_person_to_card",
    description: "Link a contact to a card, with their role there. Send person_id for someone saved, or name (and linkedin_url) to add someone new. One contact can be on many cards. Needs Read and write.",
    inputSchema: objectSchema(
      {
        record_id: stringProp,
        person_id: optionalString,
        name: optionalString,
        linkedin_url: optionalString,
        title: optionalString,
        relationship: { type: "string", enum: [...RELATIONSHIPS] },
        role: optionalString,
      },
      ["record_id"],
    ),
    write: true,
  },
  {
    name: "update_contact",
    description: "Change a contact's name, title, company, email or relationship. contact_id is the contact (person) id. Send company_id for a company already saved, or company with a name. Send only the fields to change. Returns what changed. Needs Read and write.",
    inputSchema: objectSchema(
      {
        contact_id: stringProp,
        name: optionalString,
        title: optionalString,
        company_id: optionalString,
        company: optionalString,
        email: optionalString,
        relationship: { type: "string", enum: [...RELATIONSHIPS] },
      },
      ["contact_id"],
    ),
    write: true,
  },
  {
    name: "enrich_record",
    description: "Save company research for fields that are still empty. Read list_missing_fields or get_record first and send only those fields. Set overwrite to true to replace a filled field. Needs Read and write.",
    inputSchema: objectSchema(
      {
        record_id: stringProp,
        fields: {
          type: "object",
          properties: { ...Object.fromEntries(ENRICH_INPUTS.map((key) => [key, optionalString])), description: optionalString },
          additionalProperties: false,
        },
        overwrite: { type: "boolean" },
      },
      ["record_id", "fields"],
    ),
    write: true,
  },
  {
    name: "save_draft",
    description: "Store a draft on the card: first touch, follow-up, cover letter, cv, proposal, linkedin message, or thank you. Does not send it. Needs Read and write.",
    inputSchema: objectSchema(
      { record_id: stringProp, kind: { type: "string", enum: [...SAVE_DRAFT_KINDS] }, text: stringProp },
      ["record_id", "kind", "text"],
    ),
    write: true,
  },
  {
    name: "set_lead_score",
    description:
      "Save a lead score, a good or bad verdict, and the reasons. Optional: open_questions (what is still unknown) and answers (my answers to your questions, saved as facts on the card). Needs Read and write.",
    inputSchema: objectSchema(
      {
        record_id: stringProp,
        score: { type: "integer", minimum: 0, maximum: 100 },
        verdict: { type: "string", enum: ["good", "bad"] },
        reasons: { type: "array", items: stringProp },
        open_questions: { type: "array", items: stringProp },
        answers: {
          type: "array",
          items: { type: "object", properties: { question: stringProp, answer: stringProp }, required: ["question", "answer"] },
        },
      },
      ["record_id", "score", "verdict", "reasons"],
    ),
    write: true,
  },
];

export const TOOLS_VERSION = 14;

export function publishedTools(names: { job: string; fractional: string; secondEnabled: boolean }) {
  const sentence = names.secondEnabled
    ? ` Pipelines: job is ${names.job}, fractional is ${names.fractional}.`
    : ` Pipeline: job is ${names.job}.`;
  return MCP_TOOLS.map((tool) => {
    const named = JSON.stringify(tool.inputSchema).includes('"pipeline"') || /pipeline/i.test(tool.description);
    return {
      name: tool.name,
      description: named ? `${tool.description}${sentence}` : tool.description,
      inputSchema: tool.inputSchema,
    };
  });
}

for (const tool of MCP_TOOLS) {
  if (!tool.write) continue;
  const properties = { ...(tool.inputSchema.properties as Record<string, unknown>), confirmed: { type: "boolean" } };
  tool.inputSchema = { ...tool.inputSchema, properties };
}

export const MCP_SERVER_NAME = "Iquigai CRM";

// The first line of the instructions. The server is always called Iquigai CRM;
// the CRM name and owner come from Settings > General.
export function mcpIntro(crmName: string, ownerName = ""): string {
  const name = crmName.trim();
  const owner = ownerName.trim() === "the user" ? "" : ownerName.trim();
  if (!name || name === MCP_SERVER_NAME) return `${MCP_SERVER_NAME}.`;
  return `${MCP_SERVER_NAME}: ${name}, ${owner ? `${owner}'s` : "a"} personal CRM.`;
}

export function instructionsText(
  name: string,
  fractionalLabel: string,
  ownerName = "the user",
  jobLabel = "Job search",
  secondEnabled = true,
): string {
  const job = STAGES.job.join(", ");
  const fractional = STAGES.fractional.join(", ");
  const stages = [`${jobLabel} stages: ${job}.`];
  if (secondEnabled) stages.push(`${fractionalLabel} stages: ${fractional}.`);
  return [
    mcpIntro(name, ownerName),
    `tools_version ${TOOLS_VERSION}.`,
    "Write in short plain sentences. Do not use an em dash.",
    "Never send email, never add calendar guests, and never delete a card.",
    ...stages,
    `The journey step Decide is where ${jobLabel} closes. Tick earlier steps done before closing there.`,
    "Read the Master CV with get_anti_cv before matching, drafting, or tailoring. The Master CV is the source of truth. Do not invent facts. Missing facts stay as [confirm: ...].",
    "Never attach or paste the Master CV into an application. Use it only to tailor.",
    "A new connection is read only. Ask before any write, and only write after Settings > AI connections is set to Read and write.",
    "Once writes are on, log_touch, set_next_step, give_lead_feedback, set_match_score, add_contact, update_contact_status, enrich_record, save_draft, set_lead_score, and undo_last_change run immediately. undo_last_change never asks.",
    `create_record, add_role, update_stage, update_journey, create_gmail_draft, add_interview_round, accept_suggestion, link_person_to_card, and update_contact ask first. The reply names the change. Call the same tool again with confirmed set to true only after ${ownerName} says yes.`,
    "Ticking a journey step done moves the card forward when that step maps to a later stage. It never moves the card backward, and it does not change Discarded, Lost, Closed, or Offer. Moving a card to a stage ticks the earlier steps up to that stage.",
    "create_gmail_draft saves a Gmail draft and never sends it. add_interview_round creates the round and a calendar event with no guests.",
    "Before enrich_record, call list_missing_fields or get_record. Research only the fields named in missing. Do not look up a field that already has a value. description on the card is what_they_do on enrich_record. enrich_record fills empty fields unless overwrite is true.",
    "Contacts are separate from cards. One contact can be linked to many cards, and belongs to a company. Cards at the same company share its company fields, so enrich_record changes them for every card at that company. Use search_people and get_person to read contacts. add_contact adds a contact from LinkedIn and links them to a card. When that LinkedIn URL is saved with a name that is a URL or handle, add_contact fills in the real name, and an empty title. update_contact changes a contact's name, title, company, email or relationship. update_contact_status and update_contact take the person id.",
    "save_draft stores a draft on the card (first touch, follow-up, cover letter, cv, proposal, linkedin message, or thank you) and does not send it. set_lead_score saves the score, verdict, and reasons, plus open_questions and my answers when you have them. To improve a lead score, ask me 1 to 3 short questions one at a time, show the new score next to the old one, and call set_lead_score only after I say save. get_record returns the lead score reasons, open questions, and answers.",
    "claude.ai keeps this tool list from the moment you connect. Disconnect the connector and connect it again when tools_version changes.",
  ].join(" ");
}

export async function callTool(
  name: string,
  args: unknown,
  access: McpAccess,
  deps: McpDeps,
  toolAccess: string | null = null,
): Promise<ToolResult> {
  const tool = MCP_TOOLS.find((item) => item.name === name);
  if (!tool) return { isError: true, data: { error: "Unknown tool." } };
  if (tool.write && access !== "write") return { isError: true, data: { error: READ_ONLY } };
  if (tool.write && previewReadOnly()) return { isError: true, data: { error: PREVIEW_READ_ONLY } };
  const record = asRecord(args);
  const mode = tool.write && tool.name !== "undo_last_change" ? toolModes(toolAccess)[tool.name as (typeof WRITE_TOOLS)[number]] : "allow";
  if (tool.write && mode === "ask" && !optionalBoolean(record, "confirmed")) {
    return {
      isError: false,
      data: {
        asked: true,
        changed: false,
        tool: tool.name,
        message: `Ask the user to approve this change: ${pendingChange(tool.name, record)} Then call again with confirmed: true.`,
      },
    };
  }
  try {
    const data = await runTool(tool.name, record, deps);
    return { isError: false, data: scrubMcpResult(data) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "That did not work.";
    return { isError: true, data: scrubMcpResult({ error: message }) };
  }
}

async function runTool(name: (typeof MCP_TOOL_NAMES)[number], args: Record<string, unknown>, deps: McpDeps): Promise<unknown> {
  if (name === "search_records") {
    const query = requiredText(args, "query");
    const pipeline = optionalText(args, "pipeline");
    return deps.searchRecords(query, pipeline === "all" ? null : pipeline);
  }
  if (name === "get_record") return deps.getRecord(requiredText(args, "id"));
  if (name === "list_missing_fields") {
    const pipeline = requiredText(args, "pipeline");
    if (pipeline !== "job" && pipeline !== "fractional") throw new Error("Choose job or fractional.");
    const stage = requiredText(args, "stage");
    if (!(STAGES[pipeline] as readonly string[]).includes(stage)) throw new Error("Choose a stage in that pipeline.");
    return deps.listMissingFields(pipeline, stage);
  }
  if (name === "list_due") return deps.listDue();
  if (name === "list_suggestions") return deps.listSuggestions();
  if (name === "get_metrics") return deps.getMetrics();
  if (name === "get_lead_preferences") return deps.getLeadPreferences();
  if (name === "get_anti_cv") return deps.getAntiCv();
  if (name === "search_people") {
    const relationship = optionalText(args, "relationship");
    const pipeline = optionalText(args, "pipeline");
    return deps.searchPeople({
      query: optionalText(args, "query") ?? "",
      relationship: relationship && relationship !== "all" ? relationship : null,
      pipeline: pipeline && pipeline !== "all" ? pipeline : null,
    });
  }
  if (name === "get_person") return deps.getPerson(requiredText(args, "person_id"));
  if (name === "link_person_to_card") {
    const personId = optionalText(args, "person_id");
    const personName = optionalText(args, "name");
    if (!personId && !personName) throw new Error("Send person_id, or name for someone new.");
    return deps.linkPersonToCard({
      recordId: requiredText(args, "record_id"),
      personId,
      name: personName,
      linkedinUrl: optionalText(args, "linkedin_url"),
      title: optionalText(args, "title"),
      relationship: optionalText(args, "relationship"),
      role: optionalText(args, "role"),
    });
  }
  if (name === "create_record") {
    const pipeline = requiredText(args, "pipeline");
    if (pipeline !== "job" && pipeline !== "fractional") throw new Error("Choose job or fractional.");
    return deps.createRecord({
      pipeline,
      company: requiredText(args, "company"),
      role: optionalText(args, "role"),
      stage: optionalText(args, "stage"),
      link: optionalText(args, "link"),
      notes: optionalText(args, "notes"),
      website: optionalText(args, "website"),
      linkedin: optionalText(args, "linkedin"),
      forceNew: optionalBoolean(args, "force_new"),
    });
  }
  if (name === "add_role") {
    return deps.addRole({
      id: requiredText(args, "record_id"),
      title: requiredText(args, "title"),
      url: requiredText(args, "url"),
    });
  }
  if (name === "update_stage") {
    return deps.updateStage({
      id: requiredText(args, "id"),
      stage: requiredText(args, "stage"),
      step: optionalText(args, "step"),
      closedReason: optionalText(args, "closedReason"),
      note: optionalText(args, "note"),
    });
  }
  if (name === "update_journey") {
    const action = requiredText(args, "action");
    const step = requiredText(args, "step");
    if (action !== "done" && action !== "current" && action !== "close") throw new Error("Choose done, current, or close.");
    if (action === "close" && step.trim().toLowerCase() !== "decide") throw new Error("Close the journey at Decide.");
    const outcome = optionalText(args, "outcome");
    if (action === "close" && (!outcome || !(CLOSE_OUTCOMES as readonly string[]).includes(outcome))) throw new Error("Choose an outcome.");
    return deps.updateJourney({
      id: requiredText(args, "id"),
      step,
      action,
      date: optionalDate(args, "date"),
      outcome,
    });
  }
  if (name === "log_touch") {
    const channel = requiredText(args, "channel");
    if (!(TOUCH_CHANNELS as readonly string[]).includes(channel)) throw new Error("Choose a channel.");
    const direction = optionalText(args, "direction");
    if (direction && direction !== "in" && direction !== "out") throw new Error("Direction is in or out.");
    return deps.logTouch({
      id: requiredText(args, "id"),
      channel,
      summary: requiredText(args, "summary"),
      date: optionalDate(args, "date"),
      direction: direction === "in" || direction === "out" ? direction : null,
    });
  }
  if (name === "set_next_step") {
    return deps.setNextStep({
      id: requiredText(args, "id"),
      nextStep: requiredText(args, "nextStep"),
      date: optionalDate(args, "date"),
    });
  }
  if (name === "give_lead_feedback") {
    return deps.giveLeadFeedback({
      id: requiredText(args, "id"),
      verdict: requiredChoice(args, "verdict", ["good", "bad"]),
      reasons: requiredStrings(args, "reasons"),
      note: optionalText(args, "note") ?? "",
    });
  }
  if (name === "set_match_score") {
    return deps.setMatchScore({
      id: requiredText(args, "record_id"),
      score: requiredScore(args),
      reasons: requiredStrings(args, "reasons"),
    });
  }
  if (name === "undo_last_change") return deps.undoLastChange();
  if (name === "create_gmail_draft") {
    return deps.saveGmailDraft({
      recordId: requiredText(args, "record_id"),
      to: requiredText(args, "to"),
      subject: requiredText(args, "subject"),
      body: requiredText(args, "body"),
    });
  }
  if (name === "add_interview_round") {
    const round = requiredChoice(args, "round", INTERVIEW_ROUND_TYPES);
    const date = optionalDate(args, "date");
    if (!date) throw new Error("Add date.");
    return deps.addInterviewRound({
      recordId: requiredText(args, "record_id"),
      round,
      date,
      interviewer: requiredText(args, "interviewer"),
    });
  }
  if (name === "accept_suggestion") return deps.acceptSuggestion({ suggestionId: requiredText(args, "suggestion_id") });
  if (name === "add_contact") {
    return deps.addContact({
      recordId: requiredText(args, "record_id"),
      linkedinUrl: requiredText(args, "linkedin_url"),
      name: requiredText(args, "name"),
      position: optionalText(args, "position"),
    });
  }
  if (name === "update_contact_status") {
    const status = personStatus(requiredText(args, "status"));
    if (!status) throw new Error("Choose Not contacted, Invite sent, Connected, Replied, or No answer.");
    return deps.updateContactStatus({ contactId: requiredText(args, "contact_id"), status });
  }
  if (name === "update_contact") {
    const input: UpdateContactInput = {
      contactId: requiredText(args, "contact_id"),
      name: optionalText(args, "name"),
      title: optionalText(args, "title"),
      companyId: optionalText(args, "company_id"),
      company: optionalText(args, "company"),
      email: optionalText(args, "email"),
      relationship: optionalText(args, "relationship"),
    };
    if (input.relationship && !(RELATIONSHIPS as readonly string[]).includes(input.relationship)) {
      throw new Error(`Choose one of these relationships: ${RELATIONSHIPS.join(", ")}.`);
    }
    if (!input.name && !input.title && !input.companyId && !input.company && !input.email && !input.relationship) {
      throw new Error("Send at least one of name, title, company_id, company, email or relationship.");
    }
    return deps.updateContact(input);
  }
  if (name === "enrich_record") {
    return deps.enrichRecord({
      id: requiredText(args, "record_id"),
      fields: fieldMap(args.fields),
      overwrite: optionalBoolean(args, "overwrite"),
    });
  }
  if (name === "save_draft") {
    return deps.saveDraft({
      id: requiredText(args, "record_id"),
      kind: requiredChoice(args, "kind", SAVE_DRAFT_KINDS),
      text: requiredText(args, "text"),
    });
  }
  if (name === "set_lead_score") {
    return deps.setLeadScore({
      id: requiredText(args, "record_id"),
      score: requiredScore(args),
      verdict: requiredChoice(args, "verdict", ["good", "bad"]),
      reasons: requiredStrings(args, "reasons"),
      openQuestions: args.open_questions === undefined || args.open_questions === null ? null : requiredStrings(args, "open_questions"),
      answers: answerList(args.answers),
    });
  }
  throw new Error("Unknown tool.");
}

function fieldMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Add fields.");
  const raw = { ...(value as Record<string, unknown>) };
  if ((raw.what_they_do === undefined || raw.what_they_do === null || raw.what_they_do === "") && typeof raw.description === "string") {
    raw.what_they_do = raw.description;
  }
  const fields: Record<string, string> = {};
  for (const key of ENRICH_INPUTS) {
    const item = raw[key];
    if (item === undefined || item === null || item === "") continue;
    if (typeof item !== "string") throw new Error(`${key} should be text.`);
    fields[key] = item.trim();
  }
  return fields;
}

export function pendingChange(name: string, args: Record<string, unknown>): string {
  if (name === "create_record") {
    const company = textArg(args, "company") || "a company";
    const pipeline = textArg(args, "pipeline") === "fractional" ? "fractional" : "job";
    const role = textArg(args, "role");
    return role ? `Create a ${pipeline} card for ${company} as ${role}.` : `Create a ${pipeline} card for ${company}.`;
  }
  if (name === "add_role") return `Add the role ${textArg(args, "title") || "a role"}.`;
  if (name === "update_stage") return `Move the card to ${textArg(args, "stage") || "another stage"}.`;
  if (name === "update_journey") {
    const step = textArg(args, "step") || "a step";
    const action = textArg(args, "action");
    if (action === "done") return `Mark ${step} done.`;
    if (action === "close") {
      const outcome = textArg(args, "outcome");
      return outcome ? `Close the journey at ${step} as ${outcome}.` : `Close the journey at ${step}.`;
    }
    return `Make ${step} the current step.`;
  }
  if (name === "log_touch") return `Log a touch: ${textArg(args, "summary") || "a note"}.`;
  if (name === "set_next_step") return `Set the next step to ${textArg(args, "nextStep") || "the next step"}.`;
  if (name === "give_lead_feedback") return textArg(args, "verdict") === "bad" ? "Disqualify this lead." : "Mark this lead good.";
  if (name === "set_match_score") {
    const score = args.score;
    return `Set the match score to ${typeof score === "number" ? score : "a new score"}.`;
  }
  if (name === "link_person_to_card") {
    const who = textArg(args, "name") || "this person";
    const role = textArg(args, "role");
    return role ? `Link ${who} to the card as ${role}.` : `Link ${who} to the card.`;
  }
  if (name === "create_gmail_draft") {
    const to = textArg(args, "to") || "someone";
    const subject = textArg(args, "subject");
    return subject ? `Create a Gmail draft to ${to} with the subject ${subject}.` : `Create a Gmail draft to ${to}.`;
  }
  if (name === "add_interview_round") {
    const round = textArg(args, "round") || "interview";
    const date = textArg(args, "date");
    const interviewer = textArg(args, "interviewer");
    const when = date ? ` on ${date}` : "";
    const who = interviewer ? ` with ${interviewer}` : "";
    return `Add a ${round} interview${when}${who}.`;
  }
  if (name === "accept_suggestion") return "Accept the inbox suggestion.";
  if (name === "add_contact") return `Add ${textArg(args, "name") || "a contact"}.`;
  if (name === "update_contact_status") return `Set the contact to ${textArg(args, "status") || "a new status"}.`;
  if (name === "update_contact") {
    const changes = ["name", "title", "company", "email", "relationship"].filter((key) => textArg(args, key) || (key === "company" && textArg(args, "company_id")));
    return changes.length ? `Change the contact's ${changes.join(", ")}.` : "Change the contact.";
  }
  if (name === "enrich_record") return "Save company research on this card.";
  if (name === "save_draft") return `Save the ${textArg(args, "kind") || "draft"} on this card.`;
  if (name === "set_lead_score") return `Set the lead score to ${typeof args.score === "number" ? args.score : "a new score"}.`;
  return "Change this card.";
}

function textArg(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  return typeof value === "string" ? value.trim() : "";
}

function objectSchema(properties: Record<string, unknown>, required: string[]): Record<string, unknown> {
  return { type: "object", properties, required, additionalProperties: false };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function requiredText(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || !value.trim()) throw new Error(`Add ${key}.`);
  return value.trim();
}

function optionalBoolean(args: Record<string, unknown>, key: string): boolean {
  const value = args[key];
  if (value === undefined || value === null || value === false) return false;
  if (value === true) return true;
  throw new Error(`${key} should be true or false.`);
}

function requiredScore(args: Record<string, unknown>): number {
  const value = args.score;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100) {
    throw new Error("Score should be a whole number from 0 to 100.");
  }
  return value;
}

function optionalText(args: Record<string, unknown>, key: string): string | null {
  const value = args[key];
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw new Error(`${key} should be text.`);
  return value.trim() || null;
}

function optionalDate(args: Record<string, unknown>, key: string): string | null {
  const value = optionalText(args, key);
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${key} should be YYYY-MM-DD.`);
  return value;
}

function requiredChoice<T extends string>(args: Record<string, unknown>, key: string, choices: readonly T[]): T {
  const value = requiredText(args, key);
  if (!(choices as readonly string[]).includes(value)) throw new Error(`Choose ${choices.join(" or ")}.`);
  return value as T;
}

function answerList(value: unknown): { question: string; answer: string }[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error("answers should be a list of { question, answer }.");
  return value.map((item) => {
    const row = (item ?? {}) as Record<string, unknown>;
    const question = typeof row.question === "string" ? row.question.trim() : "";
    const answer = typeof row.answer === "string" ? row.answer.trim() : "";
    if (!question || !answer) throw new Error("Each answer needs a question and an answer.");
    return { question, answer };
  });
}

function requiredStrings(args: Record<string, unknown>, key: string): string[] {
  const value = args[key];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) throw new Error(`Add ${key}.`);
  return value.map((item) => item.trim()).filter(Boolean);
}
