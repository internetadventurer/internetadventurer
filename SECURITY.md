# Security

Internet Adventurer holds people's location history, so security problems matter here more than most. It is a personal
project of Dustin Whittle, run with no guarantees ([terms](https://internetadventurer.com/terms-of-use)), but reports are
taken seriously and answered.

## Reporting a vulnerability

Report it privately: use **Report a vulnerability** on this repository's Security tab (GitHub private vulnerability
reporting), or email privacy@internetadventurer.com with "security" in the subject. Please don't open a public issue, and
don't access other people's data to prove a point: show it on your own account.

- We acknowledge within 7 days, keep you posted, and aim to fix within 90 days. Then we publish an advisory, crediting you
  if you'd like.
- **In scope:** internetadventurer.com and its API, the developer platform (OAuth, webhooks, the MCP server), the phone
  app, the client libraries in `sdks/`, and this repository's build and deploy path.
- **Out of scope:** reports from automated scanners with no shown impact, missing headers with no exploit, denial of
  service by volume, social engineering, and third-party services we use (report those to them).
- Good-faith research that respects privacy and avoids disruption is welcome. We won't take legal action over it.

## How the project protects itself

- Member data is isolated by row-level security; every query on it runs as that member.
- Secrets live only in the environment; credentials a member gives us (for their own storage) are sealed at rest.
- Every push to `main`, which deploys, must pass `mise run check` on that exact tree (`.githooks/pre-push`).
- Dependencies are locked, install scripts allowed only where listed, new releases aged three days before use, security
  fixes applied at once (`pnpm-workspace.yaml`, `.github/renovate.json5`).
- A Content Security Policy and strict headers on every page (`vercel.json`, `apps/site/server/security/csp.ts`).
- Incidents follow [the incident guide](ops/docs/incidents.md).

## Accepted risks

- **GitHub Actions is paused** (billing), so checks run on the maintainer's machine. The pre-push hook is the gate.
- **Inline styles are allowed** by the CSP (`style-src 'unsafe-inline'`): the map and the UI framework need them. Scripts
  are `'self'` only, and a stricter policy runs in report-only mode until its reports are clean.
- **One maintainer.** There is no second reviewer for a change; independent review is done by read-only agents and the
  checks above.
