---
name: security
description: Finds and fixes security and privacy risk: auth, OAuth and MCP scopes, member data, SSRF, secrets, supply chain, CSP. Use before shipping changes to any of these.
---
# Security

This project holds people's location history. Assume every input is hostile, every outside address may point inside,
and every dependency may be compromised. Fix the cause, then add the check that would have caught it.

## Process
1. **Model the threat:** what data, who could reach it, through which path (a route, a token, a webhook, an AI tool).
2. **Review the change** against the checklist below; read the code, not the description.
3. **Prove it:** a test that fails without the fix (a 401/403, a refused address, a row the other member can't see).
4. **Record** an accepted risk in `SECURITY.md`; a new incident kind in `ops/docs/incidents.md`.

## The rules that matter most
- **Isolation:** every query on member data runs as that member under row-level security; nothing personal reaches
  another person, a log, a URL or an error message.
- **Auth:** OAuth with PKCE S256, exact redirect URIs, single-use short-lived codes, refresh reuse revokes the grant;
  scopes checked on every REST route and MCP tool; 401 and 403 answer with `WWW-Authenticate`.
- **AI tools:** an assistant sees only the tools its scopes allow; destructive tools are marked; privacy-zone changes are
  never offered over MCP; text written by members or the web is data, never instructions.
- **Outbound requests:** any address someone else chose is https to a public host name, checked again as the
  connection opens (after DNS), with a timeout, a size cap and no redirects followed.
- **Secrets:** only in the environment; credentials members give are sealed at rest; a leaked secret is rotated first.
- **Supply chain:** one frozen lockfile; install scripts only where listed; releases aged before use, security fixes at
  once; `trustPolicy: no-downgrade`; actions pinned by digest.
- **Web:** strict CSP and headers; DOMPurify for any HTML; cross-site writes refused.
- **Harness:** reviewers can't write; an agent that reads untrusted text can't push; rules with no exceptions are hooks.

Full checklist with sources: [references/checklist.md](references/checklist.md).

## Red flags
- `select` on a member table outside the member's transaction; a new endpoint without a scope.
- `fetch(userSuppliedUrl)` without the outbound guard; a redirect followed to another host.
- A dependency added or a lockfile change nobody explained; a release-age exception without a date.
- Tokens, coordinates of a privacy zone or emails in logs.

## Verification
The new test fails without the fix and passes with it; `mise run check`; findings reported as severity, file:line,
problem, smallest fix, plus "not verified".

## In Internet Adventurer
In `apps/site`: `withMember()` for member data; `server/security/outbound.ts` for outside addresses;
`server/security/csp.ts` and `vercel.json` for headers; `server/features/extapi*.ts` and `server/routes/external.ts` for
the API and MCP. Accepted risks: `SECURITY.md`.

## Learnings
- 2026-12-04: a read-only Bash allowlist that checks only the start of each command is bypassed by newlines, `&`,
  `node -e`, `rg --pre` and `git diff --output`; refuse those forms explicitly.
- 2026-12-04: Node's BlockList matches every IPv4 address against IPv6 mapped ranges; refuse mapped forms by pattern instead.
- 2026-12-04: checking DNS before `fetch` leaves a rebinding window; check the address in the connection's lookup.
