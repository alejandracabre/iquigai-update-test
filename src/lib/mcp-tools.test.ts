import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { handleMcpRpc } from "./mcp-protocol";
import { MCP_SERVER_NAME, MCP_TOOL_NAMES, READ_TOOLS, WRITE_TOOLS, callTool, instructionsText, mcpIntro, publishedTools, toolModes, type McpDeps } from "./mcp-tools";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("the tool list has the Sunday reads and writes, and nothing that sends or deletes", () => {
  assert.deepEqual(MCP_TOOL_NAMES, [...READ_TOOLS, ...WRITE_TOOLS]);
  for (const name of MCP_TOOL_NAMES) {
    assert.equal(/send|delete/i.test(name), false, name);
    if (/draft/i.test(name)) assert.equal(name === "save_draft" || name === "create_gmail_draft", true, name);
  }
  const text = instructionsText("Sam CRM", "Fractional PM");
  assert.match(text, /Never send email/);
  assert.match(text, /never delete a card/);
  assert.match(text, /Master CV/);
  assert.match(text, /Never attach or paste the Master CV into an application\. Use it only to tailor\./);
  assert.match(text, /tools_version 14/);
  assert.match(text, /Job search stages/);
  assert.match(text, /Fractional PM stages/);
  const renamed = instructionsText("Job CRM", "Advisory", "the user", "Applications", false);
  assert.match(renamed, /Applications stages/);
  assert.equal(renamed.includes("Advisory stages"), false);
  const named = publishedTools({ job: "Applications", fractional: "Advisory", secondEnabled: true });
  assert.match(named.find((tool) => tool.name === "search_records")?.description ?? "", /Applications/);
  assert.match(named.find((tool) => tool.name === "search_records")?.description ?? "", /Advisory/);
  const hidden = publishedTools({ job: "Applications", fractional: "Advisory", secondEnabled: false });
  assert.equal((hidden.find((tool) => tool.name === "search_records")?.description ?? "").includes("Advisory"), false);
  assert.match(text, /only after the user says yes/);
  assert.equal(text.includes("only after Sam says yes"), false);
  assert.match(instructionsText("Job CRM", "Fractional PM", "Sam"), /only after Sam says yes/);
  assert.equal(instructionsText("Sam Dreams", "Fractional PM", "Sam").startsWith("Iquigai CRM: Sam Dreams, Sam's personal CRM. tools_version"), true);
  assert.match(text, /never moves the card backward/);
  assert.match(text, /Research only the fields named in missing/);
  assert.equal(READ_TOOLS.includes("list_missing_fields"), true);
  assert.match(text, /never sends/);
  assert.match(text, /Disconnect the connector and connect it again/);
  assert.equal(READ_TOOLS.includes("get_anti_cv"), true);
  assert.equal(WRITE_TOOLS.includes("add_role"), true);
  assert.equal(WRITE_TOOLS.includes("set_match_score"), true);
  assert.equal(WRITE_TOOLS.includes("undo_last_change"), true);
  assert.equal(WRITE_TOOLS.includes("create_gmail_draft"), true);
  assert.equal(WRITE_TOOLS.includes("add_interview_round"), true);
  assert.equal(WRITE_TOOLS.includes("accept_suggestion"), true);
  assert.equal(WRITE_TOOLS.includes("add_contact"), true);
  assert.equal(WRITE_TOOLS.includes("update_contact_status"), true);
});

test("mcp code does not send mail or delete a card", () => {
  const files = [
    "src/lib/mcp-tools.ts",
    "src/lib/mcp-create.ts",
    "src/lib/mcp-store.ts",
    "src/lib/mcp-activity.ts",
    "src/lib/mcp-protocol.ts",
    "src/lib/mcp-auth.ts",
    "src/app/api/mcp/route.ts",
    "src/app/api/oauth/token/route.ts",
    "src/app/actions/mcp.ts",
  ];
  for (const file of files) {
    const text = readFileSync(path.join(root, file), "utf8");
    assert.equal(text.includes(`${"messages"}.send`), false, file);
    assert.equal(text.includes("deleteRecord"), false, file);
    assert.equal(text.includes("createGmailDraft"), false, file);
    assert.equal(/\.delete\(/.test(text), false, file);
  }
});

test("a read only connection cannot write, and a write connection can", async () => {
  let created = 0;
  const deps = fakeDeps({
    createRecord: async () => {
      created += 1;
      return { id: "card-1" };
    },
  });
  const blocked = await callTool("create_record", { pipeline: "job", company: "Northwind" }, "read", deps);
  assert.equal(blocked.isError, true);
  assert.match(JSON.stringify(blocked.data), /read only/);
  assert.equal(created, 0);
  const asked = await callTool("create_record", { pipeline: "job", company: "Northwind", role: "Product manager" }, "write", deps);
  assert.equal(asked.isError, false);
  assert.match(String((asked.data as { message?: string }).message), /Ask the user to approve this change: Create a job card for Northwind as Product manager\./);
  assert.match(String((asked.data as { message?: string }).message), /Then call again with confirmed: true/);
  assert.equal(created, 0);
  const allowed = await callTool("create_record", { pipeline: "job", company: "Northwind", confirmed: true }, "write", deps);
  assert.equal(allowed.isError, false);
  assert.equal(created, 1);
});

test("on a read-only preview, write tools refuse and read tools still work", async () => {
  const keys = ["VERCEL", "VERCEL_ENV", "CRM_PRODUCTION_HOST", "DATABASE_URL"] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  let created = 0;
  let searched = 0;
  const deps = fakeDeps({
    createRecord: async () => {
      created += 1;
      return { id: "card-1" };
    },
    searchRecords: async () => {
      searched += 1;
      return [];
    },
  });
  try {
    Object.assign(process.env, {
      VERCEL: "1",
      VERCEL_ENV: "preview",
      CRM_PRODUCTION_HOST: "ep-example-host",
      DATABASE_URL: "postgresql://user:secret@ep-example-host-pooler.example.net/neondb",
    });
    const refused = await callTool("create_record", { pipeline: "job", company: "Northwind", confirmed: true }, "write", deps);
    assert.equal(refused.isError, true);
    assert.match(JSON.stringify(refused.data), /Preview: read only/);
    assert.equal(created, 0);
    const read = await callTool("search_records", { query: "Northwind" }, "write", deps);
    assert.equal(read.isError, false);
    assert.equal(searched, 1);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("the server is always Iquigai CRM, and the instructions name the CRM and its owner", async () => {
  assert.equal(MCP_SERVER_NAME, "Iquigai CRM");
  assert.equal(mcpIntro("Sam Dreams", "Sam"), "Iquigai CRM: Sam Dreams, Sam's personal CRM.");
  assert.equal(mcpIntro("Job CRM", "the user"), "Iquigai CRM: Job CRM, a personal CRM.");
  assert.equal(mcpIntro("", "Sam"), "Iquigai CRM.");
  assert.equal(mcpIntro("Iquigai CRM", ""), "Iquigai CRM.");
  const reply = await handleMcpRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }, "read", fakeDeps(), MCP_SERVER_NAME);
  assert.match(JSON.stringify(reply.body), /"name":"Iquigai CRM"/);
});

test("people tools read freely, and linking a person asks first", async () => {
  assert.equal(READ_TOOLS.includes("search_people"), true);
  assert.equal(READ_TOOLS.includes("get_person"), true);
  assert.equal(WRITE_TOOLS.includes("link_person_to_card"), true);
  assert.equal(toolModes(null).link_person_to_card, "ask");
  let searched: unknown = null;
  let linked = 0;
  const deps = fakeDeps({
    searchPeople: async (input) => {
      searched = input;
      return [];
    },
    linkPersonToCard: async () => {
      linked += 1;
      return { linked: true };
    },
  });
  const read = await callTool("search_people", { query: "dana", relationship: "all", pipeline: "job" }, "read", deps);
  assert.equal(read.isError, false);
  assert.deepEqual(searched, { query: "dana", relationship: null, pipeline: "job" });
  const asked = await callTool("link_person_to_card", { record_id: "r1", name: "Dana Wu", role: "Recruiter" }, "write", deps);
  assert.match(String((asked.data as { message?: string }).message), /Link Dana Wu to the card as Recruiter\./);
  assert.equal(linked, 0);
  const missing = await callTool("link_person_to_card", { record_id: "r1", confirmed: true }, "write", deps);
  assert.equal(missing.isError, true);
  const done = await callTool("link_person_to_card", { record_id: "r1", person_id: "p1", confirmed: true }, "write", deps);
  assert.equal(done.isError, false);
  assert.equal(linked, 1);
});

test("contact status takes the new list and the old words", async () => {
  const seen: string[] = [];
  const deps = fakeDeps({
    updateContactStatus: async (input) => {
      seen.push(input.status);
      return {};
    },
  });
  await callTool("update_contact_status", { contact_id: "p1", status: "Accepted" }, "write", deps);
  await callTool("update_contact_status", { contact_id: "p1", status: "Not contacted" }, "write", deps);
  const bad = await callTool("update_contact_status", { contact_id: "p1", status: "Maybe" }, "write", deps);
  assert.deepEqual(seen, ["Connected", "Not contacted"]);
  assert.equal(bad.isError, true);
});

test("update_contact asks first and sends only the fields given", async () => {
  assert.equal(WRITE_TOOLS.includes("update_contact"), true);
  assert.equal(toolModes(null).update_contact, "ask");
  const seen: unknown[] = [];
  const deps = fakeDeps({
    updateContact: async (input) => {
      seen.push(input);
      return { changed: [{ field: "name", from: "kai-r-4f2c9d1e7", to: "Kai Romero" }] };
    },
  });
  const asked = await callTool("update_contact", { contact_id: "p1", name: "Kai Romero", company: "Brightloop" }, "write", deps);
  assert.match(String((asked.data as { message?: string }).message), /Change the contact's name, company\./);
  assert.equal(seen.length, 0);
  const done = await callTool("update_contact", { contact_id: "p1", name: "Kai Romero", company: "Brightloop", confirmed: true }, "write", deps);
  assert.equal(done.isError, false);
  assert.deepEqual(seen[0], { contactId: "p1", name: "Kai Romero", title: null, companyId: null, company: "Brightloop", email: null, relationship: null });
  const empty = await callTool("update_contact", { contact_id: "p1", confirmed: true }, "write", deps);
  assert.equal(empty.isError, true);
  const bad = await callTool("update_contact", { contact_id: "p1", relationship: "boss", confirmed: true }, "write", deps);
  assert.equal(bad.isError, true);
  const readOnly = await callTool("update_contact", { contact_id: "p1", name: "Kai Romero", confirmed: true }, "read", deps);
  assert.equal(readOnly.isError, true);
  assert.equal(seen.length, 1);
});

test("close is only at Decide, and send or delete are not tools", async () => {
  let closed = 0;
  const deps = fakeDeps({
    updateJourney: async () => {
      closed += 1;
      return { id: "card-1" };
    },
  });
  const early = await callTool(
    "update_journey",
    { id: "card-1", step: "Send application", action: "close", outcome: "Withdrew", confirmed: true },
    "write",
    deps,
  );
  assert.equal(early.isError, true);
  assert.equal(closed, 0);
  const decide = await callTool(
    "update_journey",
    { id: "card-1", step: "Decide", action: "close", outcome: "Withdrew", confirmed: true },
    "write",
    deps,
  );
  assert.equal(decide.isError, false);
  assert.equal(closed, 1);
  const missing = await callTool("delete_record", { id: "card-1" }, "write", deps);
  assert.equal(missing.isError, true);
  const send = await callTool("send_email", { id: "card-1" }, "write", deps);
  assert.equal(send.isError, true);
});

test("create_record can force a new card, and read only cannot add a role or a score", async () => {
  let forced = false;
  const deps = fakeDeps({
    createRecord: async (input) => {
      forced = input.forceNew;
      return { id: "card-1", result: "created" };
    },
  });
  const created = await callTool(
    "create_record",
    { pipeline: "job", company: "Northwind", force_new: true, confirmed: true },
    "write",
    deps,
  );
  assert.equal(created.isError, false);
  assert.equal(forced, true);
  const role = await callTool("add_role", { record_id: "card-1", title: "PM", url: "https://northwind.com/jobs/pm" }, "read", deps);
  assert.equal(role.isError, true);
  const score = await callTool("set_match_score", { record_id: "card-1", score: 80, reasons: ["Scope"] }, "read", deps);
  assert.equal(score.isError, true);
});

test("undo_last_change needs write access and returns what was restored", async () => {
  let called = 0;
  const deps = fakeDeps({
    undoLastChange: async () => {
      called += 1;
      return {
        summary: "Reopened Research company on Acme Corp",
        recordId: "card-1",
        restored: { nextStep: "Research company" },
        removedRecord: false,
      };
    },
  });
  const blocked = await callTool("undo_last_change", {}, "read", deps);
  assert.equal(blocked.isError, true);
  assert.equal(called, 0);
  const result = await callTool("undo_last_change", {}, "write", deps, JSON.stringify({ undo_last_change: "ask" }));
  assert.equal(result.isError, false);
  assert.equal(called, 1);
  const text = JSON.stringify(result.data);
  assert.match(text, /Reopened Research company on Acme Corp/);
  assert.match(text, /Research company/);
});

test("a touch, the next step, lead feedback, the match score, and undo are allowed", async () => {
  const modes = toolModes(null);
  assert.equal(modes.log_touch, "allow");
  assert.equal(modes.set_next_step, "allow");
  assert.equal(modes.give_lead_feedback, "allow");
  assert.equal(modes.set_match_score, "allow");
  assert.equal(modes.undo_last_change, "allow");
  assert.equal(modes.create_record, "ask");
  assert.equal(modes.add_role, "ask");
  assert.equal(modes.update_stage, "ask");
  assert.equal(modes.update_journey, "ask");
  assert.equal(modes.create_gmail_draft, "ask");
  assert.equal(modes.add_interview_round, "ask");
  assert.equal(modes.accept_suggestion, "ask");
  assert.equal(modes.add_contact, "allow");
  assert.equal(modes.update_contact_status, "allow");
  assert.equal(modes.enrich_record, "allow");
  assert.equal(modes.save_draft, "allow");
  assert.equal(modes.set_lead_score, "allow");
  assert.equal(toolModes(JSON.stringify({ undo_last_change: "ask" })).undo_last_change, "allow");
  const saved = toolModes(JSON.stringify({ log_touch: "ask", update_stage: "allow" }));
  assert.equal(saved.log_touch, "ask");
  assert.equal(saved.update_stage, "allow");
  assert.equal(saved.set_next_step, "allow");

  let logged = 0;
  const deps = fakeDeps({
    logTouch: async () => {
      logged += 1;
      return { id: "card-1" };
    },
  });
  const touch = await callTool("log_touch", { id: "card-1", channel: "other", summary: "Sent a note" }, "write", deps);
  assert.equal(touch.isError, false);
  assert.equal(logged, 1);
  const held = await callTool(
    "log_touch",
    { id: "card-1", channel: "other", summary: "Sent a note" },
    "write",
    deps,
    JSON.stringify({ log_touch: "ask" }),
  );
  assert.match(String((held.data as { message?: string }).message), /Ask the user to approve this change: Log a touch: Sent a note\./);
  assert.equal(logged, 1);

  let drafts = 0;
  let contacts = 0;
  const more = fakeDeps({
    saveGmailDraft: async () => {
      drafts += 1;
      return { id: "card-1" };
    },
    addContact: async () => {
      contacts += 1;
      return { id: "card-1" };
    },
    addInterviewRound: async () => ({ id: "card-1" }),
    acceptSuggestion: async () => ({ id: "card-1" }),
  });
  const draft = await callTool(
    "create_gmail_draft",
    { record_id: "card-1", to: "ada@northwind.com", subject: "Hello", body: "Hi Ada" },
    "write",
    more,
  );
  assert.match(
    String((draft.data as { message?: string }).message),
    /Ask the user to approve this change: Create a Gmail draft to ada@northwind.com with the subject Hello\./,
  );
  assert.match(String((draft.data as { message?: string }).message), /Then call again with confirmed: true/);
  assert.equal(drafts, 0);
  const round = await callTool(
    "add_interview_round",
    { record_id: "card-1", round: "recruiter", date: "2026-12-10", interviewer: "Ada Example" },
    "write",
    more,
  );
  assert.match(String((round.data as { message?: string }).message), /Add a recruiter interview on 2026-12-10 with Ada Example/);
  const accepted = await callTool("accept_suggestion", { suggestion_id: "sug-1" }, "write", more);
  assert.match(String((accepted.data as { message?: string }).message), /Accept the inbox suggestion/);
  const contact = await callTool(
    "add_contact",
    { record_id: "card-1", linkedin_url: "https://www.linkedin.com/in/ada", name: "Ada Example", position: "PM" },
    "write",
    more,
  );
  assert.equal(contact.isError, false);
  assert.equal(contacts, 1);
  const confirmed = await callTool(
    "create_gmail_draft",
    { record_id: "card-1", to: "ada@northwind.com", subject: "Hello", body: "Hi Ada", confirmed: true },
    "write",
    more,
  );
  assert.equal(confirmed.isError, false);
  assert.equal(drafts, 1);
});

test("list_missing_fields is a read and rejects a stage from the other pipeline", async () => {
  let seen: { pipeline: string; stage: string } | null = null;
  const deps = fakeDeps({
    listMissingFields: async (pipeline, stage) => {
      seen = { pipeline, stage };
      return { items: [{ id: "card-1", company: "Northwind", missing: ["hq", "funding"] }] };
    },
  });
  const listed = await callTool("list_missing_fields", { pipeline: "job", stage: "Lead" }, "read", deps);
  assert.equal(listed.isError, false);
  assert.deepEqual(seen, { pipeline: "job", stage: "Lead" });
  assert.match(JSON.stringify(listed.data), /hq/);
  const wrong = await callTool("list_missing_fields", { pipeline: "job", stage: "Contacted" }, "read", deps);
  assert.equal(wrong.isError, true);
});

test("company research, a draft, and a lead score run without asking", async () => {
  let calls = 0;
  const deps = fakeDeps({
    enrichRecord: async () => {
      calls += 1;
      return { id: "card-1", filled: ["description"] };
    },
    saveDraft: async () => {
      calls += 1;
      return { id: "card-1" };
    },
    setLeadScore: async () => {
      calls += 1;
      return { id: "card-1" };
    },
  });
  const enrich = await callTool(
    "enrich_record",
    { record_id: "card-1", fields: { what_they_do: "Makes sails." } },
    "write",
    deps,
  );
  const draft = await callTool(
    "save_draft",
    { record_id: "card-1", kind: "first touch", text: "Hello from Montreal." },
    "write",
    deps,
  );
  const score = await callTool(
    "set_lead_score",
    { record_id: "card-1", score: 80, verdict: "good", reasons: ["Remote"] },
    "write",
    deps,
  );
  assert.equal(enrich.isError, false);
  assert.equal(draft.isError, false);
  assert.equal(score.isError, false);
  assert.equal(calls, 3);
  assert.equal(JSON.stringify(enrich.data).includes("Ask the user"), false);
});

test("a tool result does not keep a secret the store returned", async () => {
  const deps = fakeDeps({
    getRecord: async () => ({ id: "card-1", notes: "Bearer abc.def", password: "secret" }),
  });
  const result = await callTool("get_record", { id: "card-1" }, "read", deps);
  const text = JSON.stringify(result.data);
  assert.equal(text.includes("abc.def"), false);
  assert.equal(text.includes("secret"), false);
  assert.match(text, /\[redacted\]|\[token\]/);
});

test("an unknown method is refused and a read call does not write", async () => {
  const deps = fakeDeps();
  const method = await handleMcpRpc({ jsonrpc: "2.0", id: 1, method: "send_email" }, "write", deps, "Sam CRM");
  assert.equal(method.body && "error" in method.body, true);
  const call = await handleMcpRpc(
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "delete_record", arguments: { id: "card-1" } } },
    "write",
    deps,
    "Sam CRM",
  );
  const result = call.body?.result as { isError?: boolean; content?: Array<{ text: string }> };
  assert.equal(result.isError, true);
  assert.match(result.content?.[0]?.text ?? "", /Unknown tool/);
});

function fakeDeps(overrides: Partial<McpDeps> = {}): McpDeps {
  const unused = async () => {
    throw new Error("not used");
  };
  return {
    searchRecords: unused,
    getRecord: unused,
    listMissingFields: unused,
    listDue: unused,
    listSuggestions: unused,
    getMetrics: unused,
    getLeadPreferences: unused,
    getAntiCv: unused,
    searchPeople: unused,
    getPerson: unused,
    linkPersonToCard: unused,
    instructions: async () => "Never send email.",
    createRecord: unused,
    addRole: unused,
    setMatchScore: unused,
    updateStage: unused,
    updateJourney: unused,
    logTouch: unused,
    setNextStep: unused,
    giveLeadFeedback: unused,
    undoLastChange: unused,
    saveGmailDraft: unused,
    addInterviewRound: unused,
    acceptSuggestion: unused,
    addContact: unused,
    updateContactStatus: unused,
    updateContact: unused,
    enrichRecord: unused,
    saveDraft: unused,
    setLeadScore: unused,
    pipelineSettings: async () => ({ job: "Job search", fractional: "Freelance & consulting", secondEnabled: true }),
    ...overrides,
  };
}

test("set_lead_score takes open questions and answers", async () => {
  let saved: unknown = null;
  const deps = fakeDeps({
    setLeadScore: async (input: unknown) => {
      saved = input;
      return { ok: true };
    },
  } as never);
  const result = await callTool(
    "set_lead_score",
    { record_id: "r1", score: 70, verdict: "good", reasons: ["Remote"], open_questions: ["Budget?"], answers: [{ question: "Remote?", answer: "Yes" }] },
    "write",
    deps,
  );
  assert.notEqual(result.isError, true);
  assert.deepEqual(saved, { id: "r1", score: 70, verdict: "good", reasons: ["Remote"], openQuestions: ["Budget?"], answers: [{ question: "Remote?", answer: "Yes" }] });
  await callTool("set_lead_score", { record_id: "r1", score: 70, verdict: "good", reasons: [] }, "write", deps);
  assert.deepEqual(saved, { id: "r1", score: 70, verdict: "good", reasons: [], openQuestions: null, answers: [] });
  const bad = await callTool("set_lead_score", { record_id: "r1", score: 70, verdict: "good", reasons: [], answers: [{ question: "x" }] }, "write", deps);
  assert.equal(bad.isError, true);
});
