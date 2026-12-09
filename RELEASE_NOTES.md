# Iquigai CRM v0.2.0 beta

TL;DR: Contacts and companies shared across cards, a new three-column card window, and one-click job matching with lead scores you can improve.

## What's new

- **Contacts.** One person across many cards, with a Contacts tab and a page for each contact. Each contact belongs to a company and has a role on each card: Founder, Hiring manager, Recruiter, Interviewer, Client, Referrer, or Other. A contact whose name is still a LinkedIn link is flagged with a suggested real name, and a "Needs a name" filter finds them.
- **Companies shared by cards.** Cards at the same company share one company record. Edit the website, HQ, funding, or hiring details once and every card at that company shows it. The card says "Shared by N cards" and links the other opportunities.
- **Three-column card window.** Opportunity (next step, job description, match, lead score, interviews, touches, drafts, notes), Company, and Contacts. L shows three columns, M shows two, S and phones stack them.
- **Journey chips.** One row per phase (Apply, Interview, Close; or Reach out, Pitch, Close) with "step X of Y · next: ...". Click a chip to tick or untick it. On a phone only the current phase shows, with "Show all steps".
- **Drafts menu.** "New draft" offers the types for the card's pipeline: Tailored CV and Cover letter for job search, Proposal for freelance, and Email first touch, Email follow-up, LinkedIn message, and Thank you note for both. CVs and cover letters use your Master CV only and mark gaps as [confirm: ...]. Nothing is ever sent.
- **Get job description.** Reads Ashby, Greenhouse, and Lever job posts directly, then the page itself. If it can't, it says why and lets you paste.
- **Match with Run match.** Clear states: Get job description, Run match, then the score with + and - reasons, Run again, and the date. "Out of date" shows when your Master CV or the description changed. The board shows a small "Run match" on cards that are ready.
- **Lead score with reasons and "Improve this score".** The score sits under the card name. Open it for the reasons, open questions, your answers, and who scored it and when. "Improve this score" asks up to 3 questions, shows the new score next to the old one, and changes nothing until you save. Edit and Undo are there too.
- **Collapsible sections.** Each section of the card folds and shows a one-line summary. Your choice is kept in this browser.

## Improvements

- On Vercel the app finds its own public address. `CRM_PUBLIC_URL` is only needed for a custom domain.
- Google is optional, with a guided setup in Settings > Connections that needs no redeploy. Your AI app's own Gmail and Calendar connectors work too.
- New header with AI and Google status, a Settings button, and a mobile menu.
- Your CV is called Master CV everywhere.
- Preview deployments can't change your data: they open read only when they use your production database.
- "Saved" shows next to Save, and failed saves say what went wrong and keep your edits.
- Toasts about other cards no longer cover the open card.
- Possible duplicates are flagged only for the same company, pipeline, and role.
- An empty contact role on a card is suggested from the title.
- Backups include companies, contacts, and drafts.
- Lead score changes are logged on the card but never count as contact for follow-ups.
- MCP: `get_record` adds `companyInfo` and `lead`, `save_draft` takes more kinds, and there are new tools for contacts and lead scores. See `docs/mcp.md`.

## Bug fixes

- Moving a card to a stage ticks the earlier journey steps on every path: the board, the card window, a pipeline move and its undo, interview rounds, and AI tools. Only steps that happened are ticked: steps of earlier stages, plus Send application when entering Applied and Intro call when entering Freelance In progress.
- A pipeline move keeps the steps you did, by name. Cards moved between pipelines in v0.1.0 kept the other pipeline's steps; the update rebuilds them.
- Logging a touch with an empty line no longer fails: Add stays disabled until there is text.
- Errors show a plain message with an error ref instead of "Minified React error". If the card window fails to draw, it says "Something went wrong. Saved changes are safe. Unsaved edits in this card may be lost."
- Draft reply works when the card's Gmail thread can't be read.
- Automatic lead scoring and Rescore leads work again.
- A pasted job description can be matched without a job post link.
- Merging two cards moves their contacts and drafts too.
- The card header no longer shows an old stage after a move.

## Heads up

- **Back up your database first.** In the Neon console, create a branch of your database before you update. If anything goes wrong, you can restore from it.
- **The update runs data migrations on deploy.** They create companies from your cards, turn contacts into shared contacts linked to their cards and companies, copy saved drafts to the new Drafts list, rebuild and tick journeys, and mark existing lead scores as "scored earlier". Nothing is deleted. The old company and drafts columns stay in the database for one release as a safety net.
- **Check the Companies upgrade.** Optional, for technical users: after the deploy, create a Neon branch of your database and run the read-only report `npx tsx scripts/companies-report.ts` locally with `DATABASE_URL` pointing at that branch copy, not at the live database. It lists how many companies were created, which cards share one, and any card that landed in an unexpected company. It writes nothing.
- **Reconnect your AI app.** The tool list changed (tools_version 14). In Claude, ChatGPT, Cursor, or Codex, remove the CRM connector and add the same URL again, then check that the instructions start with tools_version 14.
- How to update: `docs/update.md`.
