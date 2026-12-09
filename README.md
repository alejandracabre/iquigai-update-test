# Iquigai CRM

Pronounced like ikigai. A small, private CRM for one person's job search and freelance work. Find your ikigai. Track the path.

Your data stays in your database. Each install is one person's CRM on their own Vercel project. There is no shared service and no account with us.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Falejandracabre%2Fiquigai&project-name=iquigai-crm&repository-name=iquigai-crm&env=APP_PASSWORD,APP_SECRET&envDescription=The%20password%20that%20logs%20you%20in%2C%20and%20a%20long%20random%20string%20that%20signs%20the%20session%20cookie.&envLink=https%3A%2F%2Fgithub.com%2Falejandracabre%2Fiquigai%2Fblob%2Fmain%2Fdocs%2Fsetup.md&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D)

Setup takes about 15 minutes. Follow `docs/setup.md`.

## What's new in v0.2.0

- **Contacts** linked to companies, with a role on each card.
- **Companies shared by cards**: edit the company once, every card at that company shows it.
- **Three-column card window** (Opportunity, Company, Contacts) with collapsible sections.
- **Journey chips**, one row per phase, ticked automatically when a card moves.
- **Drafts menu**: tailored CV, cover letter, proposal, emails, LinkedIn message, thank you note. Nothing is sent.
- **Get job description** from the job post link, then **Run match** against your Master CV.
- **Lead score** with reasons, open questions, and "Improve this score".

Full notes: `RELEASE_NOTES.md`. Updating from v0.1.0: back up your database first, then follow "Get new versions" below. Reconnect your AI app after the update (tools_version 14).

## What it does

- **Two pipelines on a board.** Job search (Lead, Applied, In progress, Offer, Discarded) and freelance work (Lead, Contacted, In progress, Closed, Lost). Drag cards, or use the dropdown on a phone.
- **Today list.** Cards with a next step due, or no touch in 14 days, show up so nothing goes quiet.
- **Companies and contacts.** Cards at one company share its details. Contacts belong to a company and have a role on each card.
- **Interview rounds and steps.** Adding a round moves the card forward and records how far each process got. Nothing moves backwards on its own.
- **Gmail and Calendar, read only.** New mail becomes suggestions you approve before anything changes. The CRM saves drafts in Gmail. It never sends email.
- **AI help, your choice.** Enrich a company, score a lead, match a posting to your CV, or draft a short reply. Use your own Anthropic key, or skip the key and do the same work in a chat app through the MCP connector.
- **MCP server.** Connect a chat app with the link in Settings > AI connections. New connections are read only. Writes are allowed per tool, and every write can be undone.
- **Performance page.** A funnel of how far each application got.
- **Weekly backups** to Vercel Blob, a light sand theme with dark mode, and push reminders.

## Deploy on Vercel

1. Click **Deploy with Vercel** above. It copies the repo to your GitHub and adds a Neon Postgres database to the project.
2. Fill in the two variables it asks for:
   - `APP_PASSWORD`: the password that logs you in at `/crm/login`.
   - `APP_SECRET`: a long random string. Run `openssl rand -base64 32`.
3. The first production build applies the database migrations.
4. Nothing else is needed for the address. On Vercel the app uses your production domain plus `/crm`. Set `CRM_PUBLIC_URL` (and optionally `CRM_ALLOWED_ORIGINS`) only for a custom domain, then redeploy.
5. Optional: add `ANTHROPIC_API_KEY`, Google (`docs/google-setup.md`, set up from Settings with no redeploy), push keys, `CRON_SECRET`, and a Blob store for backups. Every variable is explained in `.env.example`.

`CRM_PRODUCTION_HOST` is not needed for production. Preview builds skip migrations. Best practice: point Preview deployments at a separate Neon branch and set `CRM_PRODUCTION_HOST` for Preview. If you can't, Iquigai makes previews read only when they use your production database, or when `CRM_PRODUCTION_HOST` is not set for Preview.

## Run it locally

You need Node 22 and a Neon Postgres database. Use a Neon branch made for development, never your production one.

```bash
npm install
cp .env.example .env.local
```

Set `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `APP_SECRET`, and `CRM_PRODUCTION_HOST` in `.env.local`. `CRM_PRODUCTION_HOST` is a short piece of your production host name. Outside Vercel, every write prints the database host and refuses when this marker is empty or the host contains it, so a laptop cannot write to production by mistake. Then:

```bash
npx prisma generate
DATABASE_URL="$DATABASE_URL_UNPOOLED" npx prisma migrate deploy
npm run seed
npm run dev
```

Open [http://localhost:3000/crm](http://localhost:3000/crm). Leave `APP_PASSWORD` empty locally to skip the password form.

`npm run seed` loads fictional demo cards. Settings > Data deletes them in one click.

## Connect a chat app

Open Settings > AI connections and copy the link under **Connect your AI**. Step by step setup for each app is in `docs/mcp.md`. To get new versions later, see `docs/update.md`.

What each app needs (checked Dec 6, 2026; ChatGPT updated Dec 9):

- **Claude** (claude.ai, Claude Desktop): custom connectors work on every plan, including Free. Free allows one custom connector. On Team and Enterprise, an owner adds the connector first. The CRM must be reachable on the public internet, which a Vercel deploy is.
- **ChatGPT**: custom MCP servers need Developer mode on the web. Plans vary, check yours.
- **Claude Code, Cursor, Codex**: connect with a bearer token from Settings > AI connections. See `docs/mcp.md`. Cursor should work, not tested yet.

## Get new versions

Your deploy is your own copy of this repo. To update:

1. Read the release notes on the [releases page](https://github.com/alejandracabre/iquigai/releases).
2. Back up your database: in the Neon console, create a branch of it.
3. If your repo is a fork, open it on GitHub and click **Sync fork**, then **Update branch**. If you used the Deploy button, your repo is not a fork: follow the one-time steps in `docs/update.md`.
4. Vercel deploys the new version and runs the database migrations during the build.
5. If the release notes say the tool list changed, remove the connector in your chat app and add it again.

Your data, password, and Vercel variables are not part of the code, so updating does not touch them. Details and rollback: `docs/update.md`.

## Privacy

- Your data stays in your database. Nothing is sent anywhere you did not configure.
- AI calls go only to the provider whose key you add, or to the chat app you connect.
- Gmail access reads mail, applies the label `CRM`, and saves drafts. There is no send button and no send code path.
- The site is marked noindex.

## Stack

Next.js (App Router), TypeScript, Tailwind, Prisma with Neon Postgres, dnd-kit, the Anthropic SDK, and googleapis. The app is served under `/crm`.

## Contributing

See `CONTRIBUTING.md`. Security reports go through `SECURITY.md`. Everyone follows `CODE_OF_CONDUCT.md`.

## License

Apache License 2.0. See `LICENSE`.
