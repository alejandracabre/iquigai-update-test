# Google Calendar

The CRM writes events only on your calendars. It never adds guests, and every write uses `sendUpdates: none`, so Google does not email anyone.

## Interviews

When an interview round has a date, the CRM creates an event on your primary calendar:

`Interview: {Company}, {step}`

The description has the role, the interviewer, a link to the card, and a prep link when a task on the card has a document URL. Changing the round updates the event. Clearing the date, or marking the round cancelled, deletes the event. The event id is stored on the round.

## Follow-ups

Settings has "Follow-ups on my calendar", on by default. Due items from Today become all-day events on a separate calendar named `{CRM_NAME} follow-ups`. Turning the setting off deletes those events. It does not delete the calendar.

## Calendar back into the CRM

Once a day the CRM reads the next 30 days on the primary calendar. An event that matches a company name, an alias, or a company email domain becomes an "Add interview round" suggestion. Public inboxes such as Gmail do not count as a company domain. A day that already has a round is skipped. Events the CRM created are skipped.

Suggestions wait in `/crm/inbox`. Nothing is added until you choose Add round. Dismiss leaves the calendar event alone and does not create a round.

Sync calendar on the Google settings card runs the same job immediately.

## Schedule

`vercel.json` runs `/crm/api/cron/calendar` at 12:00 UTC. That is 7:00am Toronto in winter and 8:00am in summer. Hobby plans allow one run a day. The route requires `CRON_SECRET`, the same bearer token as the morning digest.
