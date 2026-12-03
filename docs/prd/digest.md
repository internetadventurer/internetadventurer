<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: The quiet digest

3 Dec 2026 · Status: **Backlog** (vision rank 8). "On this day" exists at `/day`; memories ("a year ago today") show on
the Timeline; nothing is sent.

## Problem

Resurfacing is what brings people back, and only a merged archive can do it across sources. Most apps overdo it. Ours
must be quiet: silent when there is nothing worth saying.

## Users and jobs

- **Member:** "Once a week, if there's something, tell me: on this day, a trip recap, a new country this year."

## Scope

**In:** an opt-in weekly or monthly email (and later a push from the phone app) with up to three items: on this day,
a trip just ended, milestones; nothing sent when empty; one-click unsubscribe.

**Not in:** marketing, other members' activity, anything public.

## What others do

Google Photos memories and Timehop resurface often and noisily; Swarm sends year-in-review once. Ours is cross-source, opt-in and silent when empty. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| DG1 | Opt-in | Off by default; Account › Digest chooses weekly or monthly. |
| DG2 | Silent when empty | No email when no item scores above the threshold. |
| DG3 | Items | On this day (a year or more ago, with a photo of the member's own), trip recap (ended in the last period), milestones (new country, 100th city). |
| DG4 | Private | Only the member's own data; privacy zones respected; no companions' names unless they approved being added. |
| DG5 | Unsubscribe | One click, List-Unsubscribe headers (Resend, as the newsletter). |

## Data sources

The member's archive.

## Data model

`digest_prefs` in the member's `kv` (`digest = weekly|monthly|off`), last sent time.

## Code

`server/features/digest.ts` (new), `server/features/email-templates.ts`, the cron in `server/routes/system.ts`.

## API

`GET/PUT /api/v1/digest`.

## Web

Account › Digest with a preview of what would be sent now.

## Privacy and abuse

Email content is the member's own; thumbnails come from their library.

## Costs

Resend sends counted against the plan; silent weeks cost nothing.

## Plan

1. Weekly email with on-this-day and milestones; 2. trip recap; 3. phone push.

## Acceptance tests

- Unit: an empty week sends nothing; a member with digest off never gets one; a photo inside a privacy zone is never picked.
- Browser: preview shows the same items the job would send.

## Open questions

- [ ] Default period when turned on: weekly or monthly? Proposed: monthly.
