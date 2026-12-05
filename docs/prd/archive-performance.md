<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: A record that stays fast at 100,000+ check-ins

5 Dec 2026 · Status: **Phase 1 built** (the home) · Research: [two journeys](../research/journeys.md)

## Problem

The members who care most have the most data: decades of check-ins, millions of points. Slow pages break the daily
habit. Until now nothing measured the site at that size.

## Measured (phase 1, 5 Dec 2026)

A demo member with 60,000 check-ins (`DEMO_CHECKINS=60000 mise run demo`):

| Page | Before | After |
|---|---|---|
| Signed-in home, data downloaded | 6.5 MB (6.2 MB of it every trip, to show the latest) | 67 KB |
| Public home, files downloaded (compressed) | 327 KB in 38 files | 259 KB in 22 files |

What changed: `GET /api/v1/trips?view=summary`; the dashboard is its own chunk; lower sections load near the screen
(`NearView`); ranked lists send 10 and page the rest (`GET /api/v1/top/:kind`); the code font is gone.

## Requirements

| # | Requirement | Acceptance criteria |
|---|---|---|
| AP1 | A heavy fixture | `DEMO_CHECKINS` in the demo (built); a test fixture of 250,000 check-ins and 5 million points for the budgets below. |
| AP2 | Home budget | The signed-in home downloads under 150 KB of data and shows Your atlas in under 1 s on a warm server at 250,000 check-ins. |
| AP3 | Lists never send everything | Every list answers in pages (top 10, then 100 at a time to 2,000); no endpoint used by a page returns an unbounded list. |
| AP4 | Check-ins page | `/checkins` first page under 500 ms p95 with keyset pagination. |
| AP5 | Trips page | `/trips` sends the newest 100 trips and pages back; filters run on the server. |
| AP6 | Rollups | Stats come from daily rollups updated on each write, not from scans of every check-in. |
| AP7 | Budgets in the gate | `mise run check` fails when a budget regresses (bundle sizes already do: `web/scripts/budget.mjs`). |

## Tests

- The trips summary is under half the size of the full answer (built, `tests/toplists.test.ts`).
- Ranked lists cap at 100 a page and 2,000 in all (built).
- AP2 and AP4 as timed tests against the heavy fixture.
