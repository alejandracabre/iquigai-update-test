# MCP

Remote MCP: `{CRM_PUBLIC_URL}/api/mcp` (streamable HTTP, one JSON response per call).

The URL in this file is an example. Replace `https://your-domain.com/crm` with your own `CRM_PUBLIC_URL`.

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

## ChatGPT

Custom MCP servers work on ChatGPT web only. Business and Enterprise/Edu can use every tool, including writes. Pro is read only.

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

Read: `search_records`, `get_record`, `list_missing_fields`, `list_due`, `list_suggestions`, `get_metrics`, `get_lead_preferences`, `get_anti_cv`. `instructions` is a prompt and a resource, and it includes `tools_version`.

Write, only after Allow writes: `create_record`, `add_role`, `update_stage`, `update_journey`, `log_touch`, `set_next_step`, `give_lead_feedback`, `set_match_score`, `undo_last_change`, `create_gmail_draft`, `add_interview_round`, `accept_suggestion`, `add_contact`, `update_contact_status`, `enrich_record`, `save_draft`, `set_lead_score`.

Once writes are on, `log_touch`, `set_next_step`, `give_lead_feedback`, `set_match_score`, `add_contact`, `update_contact_status`, `enrich_record`, `save_draft`, `set_lead_score`, and `undo_last_change` run immediately. `undo_last_change` never asks. `create_record`, `add_role`, `update_stage`, `update_journey`, `create_gmail_draft`, `add_interview_round`, and `accept_suggestion` ask first. The reply names the change and says to call again with `confirmed` set to true. Settings > AI connections shows Allowed or Asks first for each write tool except undo, which stays allowed.

`create_gmail_draft` saves a draft in Gmail and never sends it. `add_interview_round` creates the round and a calendar event with no guests. `add_contact` and `update_contact_status` use the contact list. Statuses are Invite sent, Accepted, Replied, and No answer. Every write is in the activity log, so undo can reverse it.

`get_record` includes description, employees, hq, funding, remote policy, and LinkedIn. `missing` names the empty company fields. `list_missing_fields` takes a pipeline and a stage and lists cards that still have empty company fields, with those field names.

Ticking a step done with `update_journey` moves the card forward when that step belongs to a later stage. It does not move the card backward, and it leaves Discarded, Lost, Closed, and Offer alone. `update_stage` ticks the earlier steps up to the stage you chose. Undo puts the card and those steps back.

`enrich_record` saves website, LinkedIn, employees, remote policy, HQ, funding, and what they do. Research only the fields named in `missing`. Do not look up a field that already has a value. It fills empty fields only, unless `overwrite` is true. `description` on the card is `what_they_do` on `enrich_record`. `save_draft` stores a first touch, follow-up, or cover letter on the card and does not send it. `set_lead_score` saves the score, the verdict, and the reasons.

These three run immediately, so the CRM can be used with no API key. In the app, each AI button then says "Do this in Claude, ChatGPT, or Cursor" and has a Copy prompt button.

No tool sends email or deletes a card. Results drop passwords, tokens, and database URLs.

## First 5 things to ask

1. Find roles with jobmcp and add them.
2. Score them against my CV.
3. Log a call.
4. What's due this week?
5. Undo.
