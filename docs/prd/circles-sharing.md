<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Circles and sharing (next steps)

3 Dec 2026 · Status: **Built** for circles, precision, previews, invites, check-ins with friends and the privacy center
([check-ins, circles and privacy PRD](checkins-circles-privacy.md)). **Backlog:** per-circle delay, privacy zones with
published tests (boundary fuzzing), recommendations from your circles, overlap with a friend, the Polarsteps lessons.

## Problem

The vision lists per-circle delay and tested privacy zones as Next, because naive zones are known to leak (a home can be
found from where trails start and stop). Recommendations from people you trust are the social payoff, without ads.
Polarsteps' 2026 incident (auto-accepted followers, secret links, photo metadata) shows where sharing fails.

## Users and jobs

- **Circle keeper:** "Friends see where I was a day later, family at once."
- **Member with a home zone:** "Nobody can work out where I live from my trails."
- **Traveller:** "Places my circle has actually been near here."

## Scope

**In:** delay per circle (none, 1 hour, 1 day, 1 week); zone fuzzing (randomised radius, trail trimming); published
tests; recommendations from circles' real visits (aggregated, permissioned); overlap with a friend (both opt in);
expiring links by default; rate-limited public profile reads.

**Not in:** public feeds, likes, follower counts.

## What others do

Life360 and Find My share live location by default to family; Snap Map has ghost mode; Polarsteps' 2026 incident came from auto-accepted followers, secret links and photo metadata. Strava's privacy zones are known to leak homes from route ends. Nobody offers per-audience precision plus delay. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| CS1 | Delay | Each circle has a delay; everything it sees (check-ins, latest check-in, trips, previews, federation delivery) honours it; the preview says "Friends see this from tomorrow". |
| CS2 | Zone fuzzing | Zones hide with a per-zone random radius between the set radius and 1.5×, fixed per zone; trails are trimmed to start and end outside the fuzzed area; a published test suite tries to recover zone centres from synthetic trails and must fail beyond 300 m. |
| CS3 | Published tests | The fuzzing tests and their method are public in `docs/` and the open source repository. |
| CS4 | Recommendations | "From your circles near here": places where at least 2 connections who share exact places with you checked in, at their precision, never naming who unless they share that. |
| CS5 | Overlap | Two members who both opt in see places and cities they have both been to, at the lower of their precisions. |
| CS6 | Links expire | New shared links (journals, plans, invites) expire after 30 days by default; the privacy center shows expiry; reads of public profiles are rate-limited. |
| CS7 | No auto-accept | Federation follows and connection requests always need a yes (built); a test guards it. |

## Data sources

Members' own data under their grants.

## Data model

`circles.delay_seconds` (new column, migration); `privacy_zones.fuzz_radius` (stored, random once);
`overlap_consents` (server-owned): `a`, `b`, `at`.

## Code

`server/features/circles.ts` (delay in the grant computation), `server/features/privacy.ts` and
`server/features/points.ts` (fuzzing, trimming), `server/features/federation.ts` (delayed delivery through the queue),
`server/features/social.ts` (CS4, CS5), `tests/zones-fuzz.test.ts`.

## API

`PATCH /api/v1/circles/:id` with `delay`; `GET /api/v1/circles/recommendations?lat&lng`; `POST /api/v1/overlap/:handle`.

## Web

Circle page: delay picker in "What it sees"; place pages: "From your circles"; profile: overlap opt-in.

## Privacy and abuse

CS2 and CS3 are the point; recommendations need 2 witnesses so one friend's visit isn't exposed.

## Costs

Delayed federation delivery uses Vercel Queues (existing).

## Plan

1. CS6, CS7 (days); 2. CS1; 3. CS2, CS3; 4. CS4, CS5.

## Acceptance tests

- Unit: a check-in shared with a 1-day-delay circle is invisible to it for 24 hours, including in federation; the fuzz attack test fails to locate any synthetic home within 300 m; a recommendation with one witness is withheld.
- Browser: set Friends to 1 day, check in, the circle preview shows it as "from tomorrow".

## Open questions

- [ ] Delay for "latest check-in" on the safety page: safety circles should probably be exempt. Proposed: emergency circle always real-time.
