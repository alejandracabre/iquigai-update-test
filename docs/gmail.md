# Gmail

The CRM reads mail, files suggestions, labels threads, and saves drafts. It never sends.

## What sync reads

The first run searches the last 14 days, excluding chats and sent mail. Later runs search mail after `lastGmailSyncAt`. Each new thread is classified as recruiter outreach, an interview invite, a rejection, a reply, a fractional lead, or other. Other is ignored and not stored.

Up to 200 threads are read in one run. A public inbox such as Gmail does not count as a company domain.

## Suggestions

Pending items live at `/crm/inbox`. The Inbox tab shows how many are waiting.

- New lead: creates a card in Job search or Fractional, column Lead. A job lead is marked origin recruiter.
- Move card: a rejection proposes Discarded / Rejected for a job, or Lost / Not a fit for fractional work. The email quote is added to the notes.
- Add interview round: date and interviewer. You can change the round type before accepting.
- Log touch: an inbound email on a card that already exists.

Accept, edit, or dismiss each one. Accepting stores the Gmail thread id on the card and applies the Gmail label "CRM". Nothing is created, moved, or logged until you accept.

## Drafts

Cards and Today items have Draft reply, Draft follow-up, and Draft thank-you. The text uses `CRM_OWNER_NAME` when that name is set, and a neutral voice when it is empty. Edit it, then Save to Gmail drafts. Open in Gmail opens that draft. There is no send button.

## Schedule

`vercel.json` runs `/crm/api/cron/gmail` at 12:00 UTC, the same slot as the calendar job. That is 7:00am Toronto in winter and 8:00am in summer. Hobby cron is daily and uses UTC, so one expression cannot follow daylight saving time.

Settings has Sync mail, which runs the same job immediately.

On Vercel Pro, a 30 minute schedule is `*/30 * * * *` on that path. Hobby plans only allow a daily cron, and a third cron job may need a paid plan. The route requires `CRON_SECRET` as a bearer token, the same secret as the other cron routes.

## Local database

Local scripts use the Neon dev branch in `.env.local`. Before a write, the command prints the database host. A host containing the `CRM_PRODUCTION_HOST` marker is production. Local sync, accept, and dismiss refuse that host. Production on Vercel is the place that writes to production, after you have reviewed a sample.

`npx tsx scripts/gmail-preview.ts` reads mail and prints sample suggestions. It does not save them and it does not move `lastGmailSyncAt`.
