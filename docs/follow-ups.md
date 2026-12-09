# Follow-ups and notifications

The CRM reminds you. It never sends email. Pushes go only to browsers you turned on in Settings. Calendar events stay on your calendar, with no guests and no mail from Google about the change. Due items can also sit on a calendar named `{CRM_NAME} follow-ups`. See `docs/calendar.md`.

## Rules

Settings lists one row per follow-up rule. Change the days, turn a row off, or add a row. A record can snooze a single reminder for 2 days, 1 week, or a date you pick. Mark done hides that reminder until the message, interview, or stage it is based on changes.

Contact later uses the date already on the card. For example, a card set to Contact later on January 5 comes back that day.

## Morning push

Vercel runs one job a day at 13:30 UTC. That is 8:30am America/Toronto in winter. During daylight time it is 9:30am. On the Pro plan, change the schedule in `vercel.json` to `30 12 * * *` for 8:30am in summer, or run it more often.

The job sends a push only when something is overdue or due today, and only if Morning count is on. Add these environment variables on Vercel before the push can go out:

- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT` (a `mailto:` address or the public site URL)
- `CRON_SECRET` (Vercel sends this as `Authorization: Bearer ...`)

Generate a VAPID pair with `npx web-push generate-vapid-keys`. Keep the private key and `CRON_SECRET` on the server only.

The New interview or reply switch is saved now and used when Gmail sync detects one.
