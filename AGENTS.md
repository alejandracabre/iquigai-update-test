# Job CRM

One-user CRM for a job search and freelance work. It can run locally or on Vercel.
The display name, public URL, and pipeline label come from environment variables. See `.env.example`.

## Stack
Next.js (App Router) + TypeScript + Tailwind, Prisma + Postgres, dnd-kit, Anthropic SDK, googleapis. The app is served under the base path /crm. A password form sets an httpOnly cookie. Google OAuth is only for Gmail and Calendar.

## Database
Local work uses the database URL in `.env.local`. Never run scripts, migrations, or deletes against the production database unless the owner explicitly agrees in that conversation. That includes `prisma migrate deploy`, `prisma db push`, seeds, imports, and one-off scripts.

Before any command that writes data, print the database host it will use. Outside a Vercel deployment, if `CRM_PRODUCTION_HOST` is missing, the write stops and says why, because the script cannot tell a production database from a dev one. If the host contains that value, stop. That endpoint is production. On Vercel (`VERCEL_ENV` is production or preview), the app writes to its own database and does not need the marker. Do not print passwords or full connection strings. Personal host names belong in `AGENTS.local.md`, which is not committed.

`npm run build` generates the Prisma client and builds the app. It does not migrate. Migrations run only in `npm run vercel-build`, which Vercel uses on deploy.

## Rules
- Keep it simple and readable. No auth beyond the APP_PASSWORD gate and Google OAuth for Gmail.
- The CRM never sends email. It reads mail, applies the Gmail label CRM, and saves drafts. There is no send button.
- Never use em dashes in UI copy or in AI-generated text.
- Mobile friendly (works at 375px). Every drag action also has a dropdown.
- Dates stored as ISO, displayed like "Dec 3", timezone America/Toronto.
- Secrets and identity stay in `.env.local` and the host's environment: DATABASE_URL, APP_PASSWORD, APP_SECRET, CRM_NAME, CRM_OWNER_NAME, CRM_PUBLIC_URL, CRM_OWNER_SITE_URL, CRM_ALLOWED_ORIGINS, CRM_PIPELINE_FRACTIONAL, CRM_PRODUCTION_HOST, ANTHROPIC_API_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
- Login is /crm/login. The cookie is httpOnly, Secure, SameSite=Lax, Path=/crm, 30 days. Five wrong passwords per IP lock the form for 15 minutes.
- Gmail OAuth callback is `{CRM_PUBLIC_URL}/api/google/callback`.
- The page is noindex. Light sand is the default palette. A dark mode toggle is stored in the browser.

## Pipelines and stages
- job columns: Lead, Applied, In progress, Offer, Discarded
  - Lead: companies from research or agents. Not applied yet. No step label.
  - Applied: the process has started (applied, recruiter reached out, or a referral was sent). No call yet. No step label.
  - In progress: at least one call. Step label: Screening, Hiring manager, Take home, Technical, Panel, Final round.
  - Offer: an offer arrived. Step label: Offer received, Accepted, Declined.
  - Discarded: the process ended before or without an offer. closedReason is required: Rejected, Ghosted, No response, Not eligible, Withdrew, Role closed, Parked. The card also shows furthestStep and the notes.
  - furthestStep only moves forward: Applied, Screening, Hiring manager, Take home, Technical, Panel, Final round, Offer received. It still moves forward when the card goes to Discarded.
  - origin is job only: applied | recruiter | referral
- fractional columns: Lead, Contacted, In progress, Closed, Lost
  - Lead: not contacted yet. No step label.
  - Contacted: outreach sent, no conversation yet. No step label.
  - In progress: at least one real conversation. Step label: Intro call, Proposal, Fee negotiation, Contact later.
  - Closed: won and done. Step label: Testimonial, or none.
  - Lost: optional reason No response, Not a fit, Budget, Went elsewhere, Ghosted, plus notes.
- aliases on a record are other names that search should find. A merged company counts once.
- Inactive: Discarded, Closed, Lost, and Offer when the step is Accepted or Declined.
- Adding an interview round moves a Lead or Applied job to In progress and sets the step from the round type (recruiter = Screening, hiring manager or founder = Hiring manager, technical = Technical, case = Take home, panel or onsite = Panel). Never move backwards. Never change an Offer or Discarded record.
- A touch, interview round, or task dated today or earlier updates lastTouchDate.
- The job funnel, when a Performance page is added, counts with furthestStep: Applied, Screening, Hiring manager, Take home or Technical (one step), Panel, Final round, Offer.

## Outreach and interviews
- Outreach format: inmail | linkedin_message | connection_note | email
- Connection status: none | requested | connected
- Interview round types: recruiter | hiring_manager | technical | case | founder | panel | onsite | other

## Follow-up rule
An active record is "due" if nextStepDate <= today, or lastTouchDate (or firstContactDate if no touch) is 14+ days ago. Skip Discarded records, and skip Offer records whose step is Accepted or Declined.

## Data sources
- Gmail: the first sync reads the last 14 days, then mail since `lastGmailSyncAt`. Threads are classified and become Suggestions. Other mail is ignored. Accepting a suggestion stores the thread id and applies the Gmail label CRM. Details are in `docs/gmail.md`.
- LinkedIn: no API. Import Connections.csv and messages.csv from LinkedIn's data export, plus a paste box.
- All synced items become Suggestions that I approve before they change data.

## Voice for drafts
Short, warm, direct. 3 to 6 sentences. Same language as the incoming message (EN, FR or ES). No em dashes, no fluff.
