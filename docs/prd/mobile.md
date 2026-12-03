<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: The phone app (next steps)

3 Dec 2026 · Status: **Partial**: the Expo app signs in with OAuth (PKCE), lists and searches check-ins, checks in with
places near you, edits and removes check-ins, and shows the account ([mobile](../mobile.md)). **Backlog:** store
release, place pages and the street lookup, background recording and live sharing, circles, safety, offline.

## Problem

Check-ins, safety and recording are phone jobs. The app is a thin client today and not yet in the stores.

## Users and jobs

- **Traveller:** "Check in, see where I am, and what's around, from my phone."
- **Mover:** "Stand outside a house and check its flood zone, internet and trash day."
- **Safety circle member:** "See a live share and get the arrival alert."

## Scope

**In:** TestFlight and Play internal testing, then store release; a Places tab (place pages at the phone's position, the
street lookup using the current position); circles view; safety (Check In, SOS, live share); background recording
([live-tracking.md](live-tracking.md)); offline queue for check-ins; push notifications (arrival alerts, digest).

**Not in:** private endpoints (the app stays an ordinary API client), ads, analytics SDKs.

## What others do

Swarm (check-in first), Polarsteps (automatic trips), Life360 (live sharing). We combine check-ins, history and place
answers with no tracking SDKs.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| MB1 | Store release | Builds through EAS, TestFlight and Play internal track ([release how-to](../../ops/docs/release-mobile.md)); privacy labels state "location: app functionality, not linked to tracking". |
| MB2 | Places tab | Shows the place page for the current city and neighbourhood (open API `getPlaceSection`), and "What's here" runs `lookupStreet` with the point only. |
| MB3 | Offline check-ins | A check-in made offline queues with its own time and an `Idempotency-Key`, and syncs later (late batches keep their times, as trust rules allow). |
| MB4 | Circles and safety | Circles list and previews; Check In with a timer; SOS; live share with a persistent notification. |
| MB5 | Recording | Background recording after explicit opt-in (LT2). |
| MB6 | Push | Expo push for arrival alerts and the digest; tokens deleted on sign-out. |

## Data sources

The open and member APIs.

## Data model

None on the server beyond `devices` push tokens (exists for recording devices; add `push_token`).

## Code

`apps/mobile/src/app/(tabs)/places.tsx`, `circles.tsx`, `safety.tsx` (new); `apps/mobile/src/lib/queue.ts` (offline);
`apps/mobile/src/lib/recording.ts`; `apps/mobile/app.json` (background modes, permissions text).

## API

Existing open and member operations, plus those in [developer-platform.md](developer-platform.md) and
[live-tracking.md](live-tracking.md).

## Web

None.

## Privacy and abuse

No third-party SDKs; location asked only when needed; background only after opt-in; the lookup sends the point only.

## Costs

Apple developer fee and EAS free tier; no data cost.

## Plan

1. MB1 with today's features; 2. MB2, MB3; 3. MB4, MB6; 4. MB5.

## Acceptance tests

- `pnpm exec tsc --noEmit`, `expo export` and `expo-doctor` pass (as today).
- A unit test for the offline queue replays two check-ins once each after reconnect (same idempotency keys).
- Manual device checklist per release: permission prompts appear only on action; background recording stops on pause.

## Open questions

- [ ] Store listing name and category; minimum OS versions.
