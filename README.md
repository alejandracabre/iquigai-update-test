# Iquigai CRM

Pronounced like ikigai. A small, private CRM for one person's job search and freelance work. Find your ikigai. Track the path.

Your data stays in your database. Each install is one person's CRM on their own Vercel project. There is no shared service and no account with us.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Falejandracabre%2Fiquigai&project-name=iquigai-crm&repository-name=iquigai-crm&env=APP_PASSWORD,APP_SECRET&envDescription=The%20password%20that%20logs%20you%20in%2C%20and%20a%20long%20random%20string%20that%20signs%20the%20session%20cookie.&envLink=https%3A%2F%2Fgithub.com%2Falejandracabre%2Fiquigai%2Fblob%2Fmain%2Fdocs%2Fsetup.md&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D)

Setup takes about 15 minutes. Follow `docs/setup.md`.

## What it does

- **Two pipelines on a board.** Job search (Lead, Applied, In progress, Offer, Discarded) and freelance work (Lead, Contacted, In progress, Closed, Lost). Drag cards, or use the dropdown on a phone.
- **Today list.** Cards with a next step due, or no touch in 14 days, show up so nothing goes quiet.
- **Interview rounds and steps.** Adding a round moves the card forward and records how far each process got. Nothing moves backwards on its own.
- **Gmail and Calendar, read only.** New mail becomes suggestions you approve before anything changes. The CRM saves drafts in Gmail. It never sends email.
- **AI help, your choice.** Enrich a company, score a lead, match a posting to your CV, or draft a short reply. Use your own Anthropic key, or skip the key and do the same work in a chat app through the MCP connector.
- **MCP server.** Connect a chat app at `{CRM_PUBLIC_URL}/api/mcp`. New connections are read only. Writes are allowed per tool, and every write can be undone.
- **Performance page.** A funnel of how far each application got.
- **Weekly backups** to Vercel Blob, a light sand theme with dark mode, and push reminders.

## Deploy on Vercel

1. Click **Deploy with Vercel** above. It copies the repo to your GitHub and adds a Neon Postgres database to the project.
2. Fill in the two variables it asks for:
   - `APP_PASSWORD`: the password that logs you in at `/crm/login`.
   - `APP_SECRET`: a long random string. Run `openssl rand -base64 32`.
3. The first production build applies the database migrations.
4. After the first deploy, set `CRM_PUBLIC_URL` to your address plus `/crm` (for example `https://iquigai-crm.vercel.app/crm`) and `CRM_ALLOWED_ORIGINS` to the same host with no scheme. Redeploy.
5. Optional: add `ANTHROPIC_API_KEY`, Google OAuth (`docs/google-setup.md`), push keys, `CRON_SECRET`, and a Blob store for backups. Every variable is explained in `.env.example`.

`CRM_PRODUCTION_HOST` is not needed on Vercel. It only protects local scripts.

Preview builds skip migrations. Point previews at a separate Neon branch, never at production.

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

The connector URL is `{CRM_PUBLIC_URL}/api/mcp`. Step by step setup for each app is in `docs/mcp.md`.

What each app needs (checked Dec 6, 2026):

- **Claude** (claude.ai, Claude Desktop): custom connectors work on every plan, including Free. Free allows one custom connector. On Team and Enterprise, an owner adds the connector first. The CRM must be reachable on the public internet, which a Vercel deploy is.
- **ChatGPT**: custom MCP servers are on ChatGPT web only. Business and Enterprise/Edu get full access, including writes, and an admin or owner adds the server. Pro can connect with read and fetch only, so the CRM's write tools will not run. OpenAI's help page does not list Plus.
- **Claude Code, Cursor, Codex**: connect with a bearer token from Settings > AI connections. See `docs/mcp.md`. Cursor should work, not tested yet.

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
