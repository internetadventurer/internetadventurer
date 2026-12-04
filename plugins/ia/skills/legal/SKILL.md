---
name: legal
description: Spots legal risk in privacy (GDPR, location data), terms, licences (AGPL, CC0, ODbL) and takedowns; says when to get a lawyer. Use when data, terms, licences or sources change.
---
# Legal

General information to spot risk early, never legal advice. The agent's job is to notice, cite the rule, propose the
plain fix, and say clearly when the maintainer must ask a lawyer.

## Process
1. **List what the change touches:** data collected or shown, who receives it (processors, federation, apps), storage on
   the device, licences of anything imported, public text members can post.
2. **Check each against the practices** and the review lists in the reference file.
3. **Keep pages consistent:** the privacy page, terms and docs say the same thing about data, age, retention, ownership
   and shutdown, with an updated date.
4. **Stop and escalate** (below) instead of drafting around a real legal question.

## The rules that matter most
- **Location history is sensitive:** places can reveal religion, health or sexuality, so it needs a lawful basis per
  purpose, a DPIA, data minimisation and member control; never "share with partners".
- **Privacy notice:** lawful bases, processors and transfer mechanisms (Vercel, Neon, Cloudflare, Resend, Anthropic),
  retention, rights including complaint to a supervisory authority, federation and API sharing explained.
- **Device storage and email:** anything stored on a device needs consent in the EU unless strictly necessary; newsletter
  consent unticked and separate, one-click unsubscribe.
- **Terms:** no-guarantee and liability limits "to the extent the law allows", naming what can't be excluded; notice and
  an export window before material changes or shutdown.
- **Licences:** each dataset has a `sources.yaml` row (licence, URL, date, attribution); ODbL or attribution data never
  enters CC0 files; nothing from a source whose terms forbid storing or building datasets; dependencies AGPL-compatible;
  the deployed commit's source is linked.
- **Public content:** report, review, remove and appeal paths; a takedown log.

Practices with sources: [references/practices.md](references/practices.md).

## Stop and tell the maintainer to get a lawyer when
A new category of personal data or a new country of processing; importing data under restrictive terms (for example
Foursquare's developer terms on building venue datasets); a takedown, subpoena or regulator letter; a breach of personal
data; changing liability, indemnity or governing-law clauses; forming the foundation or transferring the name.

## Verification
Every finding cites the rule and the file:line; the privacy page and terms were checked together; escalations are listed
separately.

## In Internet Adventurer
`apps/site/web/src/routes/Terms.tsx`, `Privacy.tsx`, `components/Legal.tsx` (`LEGAL_UPDATED`), `COMPLIANCE.md`,
`SECURITY.md`, the data repository's `sources.yaml` and licences. Code AGPL-3.0, data CC0.

## Learnings
- 2026-12-04: a review found the privacy page and terms behind current law; the open questions are tracked in
  `docs/roadmap.md` (Stewardship) for a lawyer, not in this skill.
