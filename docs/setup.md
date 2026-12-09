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

## 2. Set your public address and redeploy (3 minutes)

The app needs to know its own address. You only know it after the first deploy.

1. Copy your production domain from the Vercel project page, for example `iquigai-crm.vercel.app`.
2. Under **Settings > Environment Variables**, add:
   - `CRM_PUBLIC_URL`: `https://iquigai-crm.vercel.app/crm` (your domain plus `/crm`, no slash at the end)
   - `CRM_ALLOWED_ORIGINS`: `iquigai-crm.vercel.app` (the domain only, no `https://`)
3. Go to **Deployments**, open the latest one, and choose **Redeploy**. Variables only apply to new deployments.

If you add your own domain later, update both variables and redeploy again.

## 3. Log in (1 minute)

Open `https://your-domain/crm`. The login page asks for one password: the `APP_PASSWORD` you set in step 1. There is no username and no sign-up. Five wrong tries lock the form for 15 minutes. The session lasts 30 days.

## 4. Add demo cards (1 minute)

Open **Settings > Data** and click **Add demo cards**. Fictional companies appear on both boards so you can try dragging, the Today list, and interview rounds. Click **Delete demo cards** when you are done. Your own cards are never touched.

## 5. Connect a chat app (5 minutes)

Your connector URL is `{CRM_PUBLIC_URL}/api/mcp`, for example `https://iquigai-crm.vercel.app/crm/api/mcp`.

- **Claude** (claude.ai or Claude Desktop): Customize > Connectors > Add custom connector. Paste the URL and sign in with your `APP_PASSWORD`. Works on every plan. Free allows one custom connector.
- **ChatGPT**: web only. Business and Enterprise/Edu can use every tool. Pro is limited to read and fetch.
- **Claude Code, Cursor, Codex**: create a bearer token in **Settings > AI connections** and add it as an `Authorization: Bearer` header.

New connections are read only. To let the chat app make changes, open **Settings > AI connections**, choose **Allow writes**, and set each tool to Allowed or Asks first. Full steps for each app are in `docs/mcp.md`.

## Optional extras

- **AI buttons in the CRM**: add `ANTHROPIC_API_KEY`. Without it, each AI button gives you a prompt to run in your chat app instead.
- **Gmail and Calendar**: follow `docs/google-setup.md`. The CRM reads mail and saves drafts. It never sends email.
- **Weekly backups**: connect a Vercel Blob store to the project and set `CRON_SECRET`.
- **Push reminders**: set the three `VAPID_` variables from `.env.example`.

Every variable is explained in `.env.example`. Redeploy after you change any of them.

## Troubleshooting

- **The build fails on migrations**: check that the Neon store is connected to Production, so `DATABASE_URL_UNPOOLED` exists.
- **The chat app cannot connect**: check `CRM_PUBLIC_URL` is set and that you redeployed after setting it.
