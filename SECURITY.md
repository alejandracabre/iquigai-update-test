# Security

## Reporting a problem

Please do not open a public issue for a security problem.

Use GitHub's private reporting instead: open the Security tab of this repository and choose "Report a vulnerability". Include what you found, how to reproduce it, and what an attacker could do with it.

You should get a first reply within 7 days. Once a fix ships, the report can be made public, with credit if you want it.

## What is in scope

- The password gate, the session cookie, and the login rate limit
- The MCP server, its OAuth flow, and bearer tokens
- Google OAuth and the stored Gmail and Calendar tokens
- Anything that could send email, since the CRM must never send email
- Anything that lets one deploy read another deploy's data

## How the app protects your data

- Each install is one person's CRM with its own database. Your data stays in your database.
- One password protects the app. The cookie is httpOnly, Secure, SameSite=Lax, and lasts 30 days. Five wrong passwords lock the form for 15 minutes.
- Secrets live in environment variables, never in the repository.
- Gmail access reads mail, applies a label, and saves drafts. There is no code path that sends mail.
- Scripts, local dev, and Vercel previews refuse to write when `CRM_PRODUCTION_HOST` is missing. Outside Vercel they also print the database host and refuse when it matches. Only a Vercel production deploy writes to its own database without the marker.
