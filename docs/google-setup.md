# Connect Google

The CRM asks for one consent: read mail, create drafts, label threads, and calendar events. It does not send mail. Pushes still go only to your own browsers.

## Google Cloud

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project, or use one you already have.
2. Enable the Gmail API and the Google Calendar API.
3. Open OAuth consent screen. Choose External, then Testing. Add your own Gmail address as a test user. Leave the app in testing. Only that test user can connect.
4. Add these scopes:
   - `https://www.googleapis.com/auth/gmail.readonly`
   - `https://www.googleapis.com/auth/gmail.compose`
   - `https://www.googleapis.com/auth/gmail.labels`
   - `https://www.googleapis.com/auth/calendar.events`
5. Create an OAuth client of type Web application.
6. Add these authorized redirect URIs:
   - `{CRM_PUBLIC_URL}/api/google/callback`
   - `http://localhost:3000/crm/api/google/callback`
   - Each host in `CRM_ALLOWED_ORIGINS`, including a Vercel preview whose project name matches an allowed `*.vercel.app` host.

## Environment

Put the client id and secret in `.env.local` and in the Vercel project for Production, Preview, and Development:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

`APP_SECRET` must already be set. The CRM uses it to encrypt both Google tokens before they are stored. Restart the dev server after changing `.env.local`.

## Connect

Open Settings and choose Connect Google. Sign in as the test user and accept the one consent. The page then says Connected. Disconnect removes the tokens and revokes them at Google.

Last sync stays "Not synced yet" until a later sync job runs.
