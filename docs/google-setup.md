# Gmail and Calendar

Google is optional. There are two ways to use Gmail and Google Calendar with the CRM.

## Recommended: your AI app's own connectors

Your AI reads your CRM through the Iquigai connector and uses its own Gmail and Calendar connectors for mail and events. Nothing to set up in the CRM or in Google Cloud.

In Claude: open **Settings > Connectors**, turn on **Gmail** and **Google Calendar**, and sign in with Google. Then ask, for example, "Draft a follow-up in Gmail for my next due card." The draft lands in your Gmail. The CRM itself never sends mail.

## Advanced: connect Google to the CRM itself

The CRM then reads mail into the Inbox as suggestions, saves Gmail drafts, labels threads `CRM`, and adds calendar events by itself. It takes about 10 minutes in Google Cloud, once. Settings > Connections > Google walks you through these steps with direct links.

1. [Create a Google Cloud project](https://console.cloud.google.com/projectcreate). Any name works.
2. In that project, [enable the Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) and [enable the Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com).
3. Set up the [consent screen](https://console.cloud.google.com/auth/branding): an app name and your email. Then choose who can sign in under [Audience](https://console.cloud.google.com/auth/audience). See "Which audience to pick" below.
4. [Create an OAuth client](https://console.cloud.google.com/auth/clients/create) of type **Web application**. Under Authorized redirect URIs, add the address Settings shows with a Copy button. It is `{public address}/api/google/callback`, for example `https://iquigai-crm.vercel.app/crm/api/google/callback`. The public address is `CRM_PUBLIC_URL` when set, otherwise your Vercel production domain plus `/crm`. For local work, also add `http://localhost:3000/crm/api/google/callback`.
5. Google shows a Client ID and a Client secret. Paste both in Settings > Connections > Google and click **Test and save**. The CRM checks them with Google before it saves.
6. Click **Connect** and accept the one consent.

No redeploy is needed. The Client ID and secret are stored in your database, encrypted with a key made from `APP_SECRET`. If `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set in your host's environment, those win over what Settings saved.

## Which audience to pick

Checked against Google's documentation on Dec 7, 2026.

- **Personal**, if Google offers it. Only the Google account that created the project can sign in. Google says Personal apps are not subject to the 7-day token expiry and do not show the unverified app screen. The choice is final: a Personal project cannot be switched to External later.
- **External, in Testing.** Add your own address as a test user. Google ends the sign-in 7 days after you accept the consent. When that happens, the CRM shows **Reconnect Google** in Settings and a red "Google disconnected" pill in the header. Click it and accept again. Your data stays.
- **External, in production.** Sign-ins do not expire after 7 days, but Google shows an "unverified app" warning before you accept, because the CRM asks for restricted Gmail scopes. Google limits unverified apps to 100 users over the life of the project, which is fine for one person.

Internal is only for accounts in a Google Cloud organization, such as a company Google Workspace. A personal Gmail account cannot use it.

Even with Personal or production, a sign-in can still end: if you revoke access in your Google account, if the CRM does not use it for 6 months, or if you change your Google password (Google ends tokens with Gmail access when the password changes). The CRM shows Reconnect Google in each case.

## What the CRM asks for

| Scope | What it does | Google's class |
| --- | --- | --- |
| `gmail.readonly` | Read mail to suggest updates | Restricted |
| `gmail.compose` | Save drafts. The CRM never sends | Restricted |
| `gmail.labels` | Apply the `CRM` label | Non-sensitive |
| `calendar.events` | Add interview and follow-up events | Not labeled in the pages read; the consent screen shows the class |

## Disconnect

Disconnect removes the tokens and revokes them at Google. To stop using your own Google Cloud client, click **Remove** next to "Google Cloud client saved in Settings".
