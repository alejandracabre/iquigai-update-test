# Launch test

Do this as if you were a new user. Follow only the README and `docs/mcp.md`. Use a test database, never the one your real CRM uses.

At every step, write down:

- the clock time you started and the clock time you finished
- what you expected, and what you actually saw
- the exact error text, if any
- anything you had to guess
- a screenshot of any error

## 1. Neon branch

In the Neon console, create a branch named `launch-test`. Branch from a test database, or from an empty one. If you branch from your real CRM, it holds a copy of your real data: keep that in mind when you share screenshots.

Copy two connection strings from that branch: the pooled one and the direct (unpooled) one. Do not copy anything from the branch your real CRM uses.

Record: how long it took to create the branch, and whether the pooled and direct strings were labeled clearly.

## 2. Vercel project

Create a new Vercel project named `crm-launch-test`. Import your copy of `alejandracabre/iquigai` (your fork, or the repo the Deploy button made). Do not attach the database your real CRM uses. Do not add a custom domain. The site will be a `vercel.app` URL.

Record: the project URL Vercel shows, and any question the import asked that the README did not answer.

## 3. Environment variables

Set these on that project, for Production:

- `DATABASE_URL`: the pooled string from the `launch-test` branch
- `DATABASE_URL_UNPOOLED`: the direct string from the `launch-test` branch
- `APP_PASSWORD`: a password you choose for this test. Do not reuse the real CRM password.
- `APP_SECRET`: a new long random string. Do not reuse the real one.
- `CRM_PUBLIC_URL`: `https://<the vercel.app host>/crm`
- `CRM_ALLOWED_ORIGINS`: the vercel.app host, with no `https://` and no path
- `CRM_PRODUCTION_HOST`: not needed for Production. If you also test Preview deploys, set it for Preview too, or writes on previews refuse
- `CRM_NAME`: `Launch test`
- `CRM_PIPELINE_FRACTIONAL`: `Fractional PM`

Leave `ANTHROPIC_API_KEY` empty for this test. Google keys can stay empty.

Record: any variable the Vercel form asked for that is not in this list, and any value you were unsure how to write.

## 4. Deploy

Deploy. The first deploy of a new project is Production, so the build should run migrations against the `launch-test` branch. In the build log, confirm the database host is the `launch-test` host, not the host of your real CRM, and that the migrations applied.

Record: Ready or Error, how long the build took, and the migration lines.

## 5. Log in

Open `https://<the vercel.app host>/crm`. Sign in with the test `APP_PASSWORD`. Any username works.

Record: whether the address was `/crm` or the bare host, and whether login succeeded on the first try.

## 6. Connect a chat app

Use the connector URL `https://<the vercel.app host>/crm/api/mcp`. Do not use your production domain. The URL in `docs/mcp.md` is only an example.

In Claude, ChatGPT, Cursor, or Codex, add that URL. Sign in with the test password, or use a bearer token from Settings > AI connections. Then Allow writes.

Read the instructions resource. It should start with `tools_version 14`. If it shows an older number, remove the connector and add it again.

Ask one read question, such as what is due this week. Then ask for `get_record` on a card whose company has two cards: `companyInfo` should list both cards, and `company` should still be the company name. Do not change real cards. This database should be empty or a test copy, never your real CRM.

Then test the contact tools on a test contact whose name is a LinkedIn URL and who is linked to a card:

- Call `add_contact` with the same LinkedIn URL and a real name. The name should change to the real name. Call it again with another name: the real name stays.
- Call `update_contact` with a new title. It should ask first. Say yes: the reply lists what changed. Then call `undo_last_change`: the old title is back.
- Open the contact page. Company should show the card's company.

Then test the lead score on a test card:

- Call `set_lead_score` with a score, a verdict, reasons, `open_questions`, and `answers`. Open the card: the line under the name shows the new score, and the panel shows the reasons, the open questions, your answers, and "scored by" with the connection name. The touch history has a "Lead score" line.
- Call `get_record`: `lead` lists the same reasons, open questions, and answers.
- Call `undo_last_change`: the old score is back and the "Lead score" touch is gone.

Record: which app you used, every screen that did not match `docs/mcp.md`, the exact error if connect failed, and whether `tools_version` was 14.
