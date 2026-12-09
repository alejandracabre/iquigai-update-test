# Setup in 15 minutes

You need a GitHub account and a Vercel account. The free Vercel plan and the free Neon plan are enough.

## 1. Deploy with the Neon database (5 minutes)

1. Click **Deploy with Vercel** in the README.
2. Pick your GitHub account. Vercel copies the repo there as `iquigai-crm`.
3. When Vercel offers the Neon Postgres store, create it. Neon runs inside your Vercel project and Vercel adds `DATABASE_URL` and `DATABASE_URL_UNPOOLED` for you.
4. Fill in the two variables:
   - `APP_PASSWORD`: choose a password. This is the password that logs you in.
   - `APP_SECRET`: a long random string. On a Mac or Linux, run `openssl rand -base64 32` and paste the result.
5. Click **Deploy**. The first build applies the database migrations. Wait for it to finish.

If you imported the repo yourself instead of using the button: open the project in Vercel, go to **Storage**, choose **Create Database**, pick **Neon**, and connect it to the project for Production and Preview. Then add `APP_PASSWORD` and `APP_SECRET` under **Settings > Environment Variables** and redeploy.

Best practice: point Preview deployments at a separate Neon branch. If you can't, Iquigai makes previews read only when they use your production database.

A preview counts as using production when its database host contains `CRM_PRODUCTION_HOST`, or when that variable is not set for Preview. A read-only preview shows a banner, and reading, logging in and AI reads keep working. To save on a preview, connect a separate Neon branch for Preview and set `CRM_PRODUCTION_HOST` for Preview to a piece of your production host name.

## 2. Your public address (nothing to do)

On Vercel the app finds its own address. It uses your production domain, for example `https://iquigai-crm.vercel.app/crm`, from the `VERCEL_PROJECT_PRODUCTION_URL` variable that Vercel sets. Settings > AI connections shows the result.

Set `CRM_PUBLIC_URL` only for a custom domain that is not your Vercel production domain:

1. Under **Settings > Environment Variables**, add:
   - `CRM_PUBLIC_URL`: `https://your-domain.com/crm` (your domain plus `/crm`, no slash at the end)
   - `CRM_ALLOWED_ORIGINS`: `your-domain.com` (optional, the domain only, no `https://`). Empty allows the public address and your Vercel production domain.
2. Go to **Deployments**, open the latest one, and choose **Redeploy**. Variables only apply to new deployments.

If Settings says "No public address found", the Vercel system variables are turned off for the project. Turn them on under **Settings > Environment Variables** ("Automatically expose System Environment Variables"), or set `CRM_PUBLIC_URL`, then redeploy.

## 3. Log in (1 minute)

Open `https://your-domain/crm`. The login page asks for one password: the `APP_PASSWORD` you set in step 1. There is no username and no sign-up. Five wrong tries lock the form for 15 minutes. The session lasts 30 days.

## 4. Add demo cards (1 minute)

Open **Settings > Data** and click **Add demo cards**. Fictional companies appear on both boards so you can try dragging, the Today list, and interview rounds. Click **Delete demo cards** when you are done. Your own cards are never touched.

## 5. Connect a chat app (5 minutes)

Open **Settings > AI connections**. The top section, **Connect your AI**, shows your connector link with a copy button, for example `https://iquigai-crm.vercel.app/crm/api/mcp`.

- **Claude** (claude.ai or Claude Desktop): Settings > Connectors > Add custom connector. Paste the link and log in with your `APP_PASSWORD`. Works on every plan. Free allows one custom connector.
- **ChatGPT**: turn on Developer mode on the web and add a custom MCP server. Paste the link, choose OAuth, and log in with your `APP_PASSWORD`. Plans vary, check yours.
- **Claude Code, Cursor, Codex**: open **Advanced: Claude Code, Cursor and other apps** in the same section, create a bearer token, and add it as an `Authorization: Bearer` header.

New connections are read only. To let the chat app make changes, open **Settings > AI connections**, choose **Allow writes**, and set each tool to Allowed or Asks first. Full steps for each app are in `docs/mcp.md`.

## Optional extras

- **AI buttons in the CRM**: add `ANTHROPIC_API_KEY`. Without it, each AI button gives you a prompt to run in your chat app instead.
- **Gmail and Calendar**: the easy way is your AI app's own Gmail and Calendar connectors, with no setup here. To connect Google to the CRM itself, follow Settings > Connections > Google or `docs/google-setup.md`. No redeploy is needed. The CRM never sends email.
- **Weekly backups**: connect a Vercel Blob store to the project and set `CRON_SECRET`.
- **Push reminders**: set the three `VAPID_` variables from `.env.example`.

Every variable is explained in `.env.example`. Redeploy after you change any of them.

## Troubleshooting

- **The build fails on migrations**: check that the Neon store is connected to Production, so `DATABASE_URL_UNPOOLED` exists.
- **The chat app cannot connect**: check that the link in Settings > AI connections is your real address. If you set `CRM_PUBLIC_URL`, check it and redeploy after any change.
