<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Moving

3 Dec 2026 · Status: **Partial**: `/places/move` suggests countries from passports, home, prices, language, distance and
the member's history (`server/features/moving.ts`). Moving within the US (state to state, town to town), the moving
checklist and a move plan are backlog. Competitor research item 9: [competitors.md](../research/competitors.md).

## Problem

Most moves are within a country. A person moving from San Francisco to Vero Beach needs a comparison of the two places
and an ordered list of what to do, with who to call at each end. No competitor does this without selling leads.

## Users and jobs

- **Mover:** "Compare where I live with where I'm going, then tell me what to do and when."
- **Member:** "Use my history: places I keep going back to."

## Scope

**In:** US moves (state, county, town); a side-by-side comparison of home and destination using every section; a move
checklist joining the destination guide's first-30-days list with the leaving side (cancel or transfer utilities,
change of address with USPS, voter registration at the new address, vehicle title transfer); dates; save the plan as a
private planner trip; international moves keep today's country suggestions plus the destination country's guide.

**Not in:** movers, quotes, referral links, change-of-address services that collect personal data.

## What others do

Moving.com and Updater checklists are generic and lead-driven; BestPlaces compares two cities; Nomad List compares for remote workers. No one joins a sourced comparison with a sourced checklist and no leads. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| MV1 | US suggestions | `/places/move?from=<place>&level=town&region=US-FL` ranks towns by the chosen profile plus "compared with home" parts (cost, climate, hazards, taxes, internet). |
| MV2 | Compare | "Compare with home" opens home and destination side by side across all sections (reuses `/places/compare`). |
| MV3 | Checklist | A move checklist built from both guides: leaving tasks (from the home guide's utilities and services) and arriving tasks (destination's first 30 days), each with its deadline when sourced. |
| MV4 | Save privately | Signed-in members save the checklist as a planner trip with a checklist (`server/features/planner.ts`); readers keep it in local storage. |
| MV5 | History | Signed in, suggestions mention places the member visits often near each candidate ("you've been to Vero Beach 9 times"), from their own rows only. |
| MV6 | No leads | No partner links, no contact forms for third parties; a test fails on any outbound link with tracking parameters. |

## Data sources

All place sections; the guides; the member's own history (private).

## Data model

No new tables; the checklist is a planner trip (`planned_trips`, checklist items).

## Code

`server/features/moving.ts` (US levels, `checklist(from, to)`), `server/features/guide.ts` (export first-30-days and
leaving tasks), `web/src/routes/MovePlaces.tsx`, `web/src/components/place/Checklist.tsx`.

## API

`GET /api/v1/public/moving?from=&to=` (comparison and checklist); members: `POST /api/v1/plans` with `kind: "move"`.

## Web

A from/to picker, ranked suggestions, compare view, checklist with dates, "Save to my plans".

## Privacy and abuse

Home is taken from the member's profile or typed; typed home for readers is never stored. History parts are computed
under `withMember`.

## Costs

Compute only.

## Plan

1. Compare and checklist for the seed pair San Francisco → Vero Beach (MV2–MV4).
2. US suggestions (MV1, MV5).

## Acceptance tests

- Unit: the checklist for San Francisco → Vero Beach orders Florida driver licence and vehicle registration with their sourced deadlines; no item without a source shows a deadline; MV6 link test.
- Browser: compare the pair, save the checklist as a plan, see it in `/plans`.

## Open questions

- [ ] Include the USPS change-of-address as a link only (it costs a small identity fee and USPS data is licensed)? Proposed: link only.
