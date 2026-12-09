# Contributing

Thanks for helping. This is a small, one-person CRM, so the bar is: keep it simple and readable.

## Set up

Follow "Run it locally" in the README. Use a dev database, never a production one.

## Before you open a pull request

```bash
npx next typegen
npx tsc --noEmit
npm test
npm run lint
npm run build
```

GitHub Actions runs the same checks on every pull request.

## Rules for changes

- One topic per pull request. Small is better.
- Database changes need a Prisma migration in `prisma/migrations`. Do not use `prisma db push`.
- Any script that writes data must call `assertLocalWriteAllowed()` from `src/lib/database-host.ts` first.
- The CRM never sends email. It reads mail, applies a label, and saves drafts. Do not add a send path.
- No em dashes in UI copy, docs, or AI prompts.
- It must work at 375px wide. Every drag action also needs a dropdown.
- Dates are stored as ISO and shown like "Dec 3".
- Use fictional companies and people in tests, fixtures, and screenshots. `npm run seed` loads demo data.
- No secrets, real names, or real email addresses in code, tests, or commits.

## Reporting bugs

Open an issue with what you did, what you expected, and what happened. For security problems, see `SECURITY.md`.

## License

By contributing, you agree that your contribution is licensed under the Apache License 2.0, the same as the project.
