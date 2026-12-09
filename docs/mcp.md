# MCP

Remote MCP: `{public address}/api/mcp` (streamable HTTP, one JSON response per call). Settings > AI connections shows the full link with a copy button.

The public address is `CRM_PUBLIC_URL` when it is set. On Vercel it is empty by default, and the app uses `https://` plus your Vercel production domain plus `/crm`. The URL in this file is an example. Replace `https://your-domain.com/crm` with your own address.

A new connection is Read only. The token lasts 90 days. Allow writes per connection in Settings > AI connections. Undo never asks. The instructions resource begins with `tools_version`. claude.ai keeps the tool list from the moment you connect, so disconnect and connect again when that number changes, then read the instructions resource to confirm the new list.

## Connect from claude.ai

Works on every Claude plan. Free allows one custom connector.

1. Open Customize, then Connectors, then Add, then Custom, then Web.
2. Name it with your `CRM_NAME`.
3. URL: `https://your-domain.com/crm/api/mcp`.
4. Authentication: Sign in now.
5. [Screenshot: the custom connector form]
6. The first request gets `401` with `WWW-Authenticate` pointing at `https://your-domain.com/crm/.well-known/oauth-protected-resource`. Sign in with the CRM password. Five wrong tries in 15 minutes lock that page.
7. [Screenshot: the CRM password page]
8. Open the CRM, Settings, AI connections. The new connection is Read only. Choose Allow writes.
9. [Screenshot: Allow writes]
10. On that connection, each write tool is Allowed or Asks first. A touch, the next step, lead feedback, the match score, a contact, company research, a saved draft, a lead score, and undo run immediately. Creating a card, adding a role, moving a card, changing the journey, a Gmail draft, an interview, and accepting a suggestion ask first. Undo stays allowed.
11. [Screenshot: per-tool permissions]
12. When a tool asks, it names the change. Say yes, then the app calls the same tool again with `confirmed` set to true.
13. Settings > AI connections lists each write. Undo restores that change. `undo_last_change` does the same thing from the chat and never asks.
14. When `tools_version` changes, remove the connector and add it again with the same URL. Read the instructions resource and check the number at the start.

## Connect from Claude Desktop

1. Settings, Connectors, Add custom connector.
2. Name: your `CRM_NAME`. URL: `https://your-domain.com/crm/api/mcp`.
3. [Screenshot: Claude Desktop connector URL]
4. Sign in with the CRM password when the browser opens.
5. In the CRM, Settings > AI connections, Allow writes, then set each tool to Allowed or Asks first.
6. After a `tools_version` change, remove the connector and add the same URL again.

## Connect from Claude Code

1. Settings > AI connections, New bearer token. Copy it then. It is shown once, stored hashed, and lasts 90 days.
2. Add the server with URL `https://your-domain.com/crm/api/mcp` and header `Authorization: Bearer` plus that token.
3. [Screenshot: bearer token created, with the token hidden]
4. The connection starts as Read only. Allow writes in Settings > AI connections, then set the per-tool switches.
5. Reconnect after `tools_version` changes so the new tool list loads.

## Connect from ChatGPT

Custom MCP servers need Developer mode on the web. Plans vary, check yours.

1. In ChatGPT on the web, turn on Developer mode, then add a custom MCP server (connector).
2. URL: `https://your-domain.com/crm/api/mcp`. Authentication: OAuth. Sign in with the CRM password.
3. Allow writes in the CRM, then set Allowed or Asks first.
4. After a `tools_version` change, remove the connector and add it again.

## Connect from Cursor

Should work, not tested yet.

1. Cursor Settings, MCP, Add a custom MCP server.
2. URL: `https://your-domain.com/crm/api/mcp`. Header: `Authorization: Bearer` and a token from Settings > AI connections.
3. [Screenshot: Cursor MCP server entry]
4. Allow writes in the CRM, then set the per-tool switches.
5. Reload the MCP server in Cursor after `tools_version` changes.

## Connect from Codex

1. Add an MCP server with URL `https://your-domain.com/crm/api/mcp`.
2. Use a bearer token from Settings > AI connections: `Authorization: Bearer`.
3. [Screenshot: Codex MCP config, with the token hidden]
4. Allow writes in the CRM, then set Allowed or Asks first.
5. Start a new session after `tools_version` changes so Codex reads the new tool list.

## Tools

`tools_version` is 14. The instructions resource starts with it.

Read tools (always on):

- `search_records`: find cards by company, name, or role.
- `get_record`: one card with its journey, company fields, and lead score. `missing` lists the empty company fields.
- `list_missing_fields`: cards in a pipeline and stage with empty company fields.
- `list_due`: cards with a next step due or no touch in 14 days.
- `list_suggestions`: pending inbox suggestions.
- `get_metrics`: pipeline counts and the main rates.
- `get_lead_preferences`: what makes a good lead for you, from Settings.
- `get_anti_cv`: the Master CV from Settings, with must-haves and deal breakers.
- `search_people`: find contacts by name, title, company, or email.
- `get_person`: one contact with their company, linked cards, and touch history.

`instructions` is a prompt and a resource.

Write tools (only after Allow writes). These run right away:

- `log_touch`: log an email, call, message, or meeting on a card.
- `set_next_step`: set the next step and its date.
- `give_lead_feedback`: mark a Lead good, or disqualify it (it leaves the board).
- `set_match_score`: save a match score and its reasons.
- `add_contact`: add a contact to a card, or fill in a saved contact's missing name.
- `update_contact_status`: set a contact's outreach status.
- `enrich_record`: save company research to empty fields.
- `save_draft`: save a draft on the card. It never sends.
- `set_lead_score`: save a lead score with reasons, open questions, and answers.
- `undo_last_change`: undo the last write. It never asks.

These ask first:

- `create_record`: create a card, or match an existing one.
- `add_role`: add a role and its job post to a card.
- `update_stage`: move a card to another stage.
- `update_journey`: tick journey steps, set the current step, or close at Decide.
- `create_gmail_draft`: save a reply draft in Gmail. It never sends.
- `add_interview_round`: add an interview round and a calendar event with no guests.
- `accept_suggestion`: accept one pending inbox suggestion.
- `link_person_to_card`: link a saved contact to another card.
- `update_contact`: change a contact's name, title, company, email, or relationship.

When a tool asks first, the reply names the change and says to call again with `confirmed` set to true. Settings > AI connections shows Allowed or Asks first for each write tool and lets you change it, except undo, which stays allowed.

## After an update

When a new version changes `tools_version`, your chat app still has the old tool list. Remove the connector and add it again with the same URL, then read the instructions resource and check that it starts with the new number. In Claude Code, Cursor, or Codex, reload the server or start a new session.

## Tool details

`create_gmail_draft` saves a draft in Gmail and never sends it. `add_interview_round` creates the round and a calendar event with no guests. `add_contact` and `update_contact_status` use Contacts: a contact is shared across cards, linked to each one with a role, and belongs to a company. `link_person_to_card` links someone already in Contacts to another card. A contact with no company takes the card's company. When `add_contact` gets a LinkedIn URL that is already saved and that contact's name is empty, a URL or a handle, it saves the name you sent. It also fills an empty title. A real name is never replaced. `update_contact` changes a contact's name, title, company (`company_id`, or `company` with a name), email or relationship, and returns what changed. Undo puts the old values back. The tool names still say people and person so existing connections keep working. Statuses are Not contacted, Invite sent, Connected, Replied, and No answer. Every write is in the activity log, so undo can reverse it.

Cards belong to a company. Cards at the same company share the company fields (website, description, employees, HQ, funding, investors, LinkedIn, hiring and research fields, aliases), so `enrich_record` on one card updates every card at that company. `get_record` keeps the flat fields and adds `companyInfo`: the company id, name, and the other cards at that company. `company` is still the company name. `get_record` includes description, employees, hq, funding, remote policy, and LinkedIn. `missing` names the empty company fields. `list_missing_fields` takes a pipeline and a stage and lists cards that still have empty company fields, with those field names.

Ticking a step done with `update_journey` moves the card forward when that step belongs to a later stage. It does not move the card backward, and it leaves Discarded, Lost, Closed, and Offer alone. `update_stage` ticks the open steps of the earlier stages. It also ticks the first step of the new stage only where entering it means it happened: Send application for Applied, and Intro call for Fractional PM In progress. Undo puts the card and those steps back.

`enrich_record` saves website, LinkedIn, employees, remote policy, HQ, funding, and what they do. Research only the fields named in `missing`. Do not look up a field that already has a value. It fills empty fields only, unless `overwrite` is true. `description` on the card is `what_they_do` on `enrich_record`. `save_draft` stores a draft on the card and does not send it. `kind` is one of: first touch, follow-up, cover letter, cv, proposal, linkedin message, thank you. Each save adds a new draft; older drafts stay in the Drafts section. cv and cover letter are for job cards, proposal for fractional cards. Mark anything you are unsure of as `[confirm: ...]` so it is easy to check. `set_lead_score` saves the score, the verdict, and the reasons. It also takes `open_questions` (what is still unknown) and `answers` (a list of `{ question, answer }`, saved as facts on the card). Without `open_questions` the saved ones stay. Each change is logged on the card as a touch and can be undone. To improve a score, ask 1 to 3 short questions one at a time, show the new score next to the old one, and call `set_lead_score` only after the owner says save. `get_record` returns `lead`: score, verdict, reasons, open questions, answers, when it was scored, by whom, and in which pipeline. Cards scored before tools_version 14 show `scoredBy` as `earlier`.

Enrich, match, and lead score all work through these tools, so the CRM can be used with no API key. In the app, each AI button then says "Do this in Claude, ChatGPT, or Cursor" and has a Copy prompt button.

No tool sends email or deletes a card. Results drop passwords, tokens, and database URLs.

## First 5 things to ask

1. Find roles with jobmcp and add them.
2. Score them against my CV.
3. Log a call.
4. What's due this week?
5. Undo.
