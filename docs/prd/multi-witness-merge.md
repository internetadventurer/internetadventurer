<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Multi-witness merge (one visit, many sources)

3 Dec 2026 · Status: **Backlog** (Next; vision rank 4). Visits are found from points and matched to a check-in, a
member place or a notable place with a confidence and reason (`server/features/visits.ts`); sources are not merged into
one visit.

## Problem

One hour at a café can appear as a Swarm check-in, a Timeline stay, a Strava pause and four photos. Today they are four
records. The vision's differentiator is to show one visit with every witness and how sure we are.

## Users and jobs

- **Member:** "Show me one visit, and which sources saw it."
- **Ask your history:** "Answers should count one visit, not four."

## Scope

**In:** a `visit_witnesses` link from each visit to every record that supports it (check-in, stay, photo, activity
pause, manual entry); a confidence from the witnesses; display; correction (split, merge, detach a witness); counts
everywhere use visits, not raw records.

**Not in:** merging other people's records; AI matching.

## What others do

Google Timeline merges its own signals only; Dawarich finds visits from points; Swarm suggests check-ins from photos. No product shows one visit with every source as witnesses. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| MW1 | Witnesses | A nightly job links records within the visit's time span (± 15 minutes) and 150 m to the visit; check-ins and photos at a named place prefer that place. |
| MW2 | Confidence | Confidence = 1 − Π(1 − wᵢ) over witnesses with fixed weights (check-in 0.95, stay 0.6, photo 0.5, activity pause 0.4), shown as a band with the list. |
| MW3 | Corrections | Detach a witness, split a visit, merge two; corrections survive recomputes (as trip edits do). |
| MW4 | One count | Stats, days per country and Ask count visits; raw records remain available. |
| MW5 | Provenance | Each visit lists its witnesses with source, import and time received. |

## Data sources

The member's own records.

## Data model

`visit_witnesses` (member table, RLS forced): `user_id`, `visit_id`, `kind`, `ref`, `weight`, `added_by` (`auto|member`).

## Code

`server/features/visits.ts` (witness linking), `server/features/ask.ts` and stats readers (MW4),
`web/src/routes/Timeline.tsx` (visit card with witnesses).

## API

`GET /api/v1/visits/:id` with witnesses; open API `getVisit`.

## Web

A visit card listing each witness with an icon and source; correction menu.

## Privacy and abuse

All under `withMember`; nothing shared beyond the member's own audiences.

## Costs

Nightly compute per member.

## Plan

1. Linking and display (MW1, MW2, MW5); 2. corrections (MW3); 3. counts (MW4).

## Acceptance tests

- Unit: a check-in, a stay and two photos within 10 minutes and 80 m form one visit with confidence ≥ 0.98; a detached photo stays detached after a recompute.
- Browser: open a day on the Timeline, see one visit with four witnesses.

## Open questions

- [ ] Weights: fixed, or tuned from members' corrections later?
