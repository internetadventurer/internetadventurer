<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Live recording and live sharing

3 Dec 2026 · Status: **Backlog** (Later in the roadmap). The phone app asks for location only while open; safety has
last seen, Check In and SOS on the web without live points. Competitor research items 14 and 15.

## Problem

Every history app newer than ours records automatically (Dawarich 1.0, Google Timeline on device, Polarsteps), and Find
My and Snap Map set the expectation for time-boxed live sharing. We rely on imports, so gaps grow from the day a member
joins.

## Users and jobs

- **Member:** "Record my days in the background, privately, without draining my battery."
- **Self-hoster:** "Send my OwnTracks or Overland points straight in."
- **Emergency circle:** "See where she is until she's home, then it stops."

## Scope

**In:** ingestion endpoints for OwnTracks (HTTP mode) and Overland; background recording in the phone app (opt-in,
significant-change and visit monitoring, batched upload); time-boxed live sharing with one circle ("until 10 pm",
"until I arrive"), arrival alerts, pause; points go to the existing points layer with privacy zones applied.

**Not in:** always-on sharing by default, selling or sharing location with anyone else, contact with emergency
services.

## What others do

Life360, Find My and Snap Map share live by default with groups; Dawarich 1.0 and Google Timeline record automatically; OwnTracks and Overland send to self-hosted servers. We add time-boxed sharing and recording into an archive the member owns. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| LT1 | OwnTracks and Overland | `POST /api/external/v1/location/owntracks` and `/overland` accept their native payloads with a personal key (`location.write` scope), batch them through `points.ingest`. |
| LT2 | Background recording | The phone app records with OS significant-change and visit APIs only after an explicit opt-in screen; uploads in batches when on Wi-Fi or every 30 minutes; a pause control; zones applied on the server. |
| LT3 | Live share | A member starts a share with one circle for a duration or until arrival; the circle sees the latest point (or city precision if the circle's precision is lower); the share ends by itself; every view is logged for the member. |
| LT4 | Arrival alerts | "Tell Family when I arrive at home": one notification on entering the area; the place itself stays private. |
| LT5 | Off by default | Nothing records or shares until turned on; the privacy center lists active shares with Stop. |

## Data sources

The member's devices.

## Data model

`live_shares` (new, server-owned): `id`, `owner`, `circle_id`, `until`, `until_arrival_area`, `created_at`, `ended_at`;
`live_share_views` (owner-readable); points as today.

## Code

`server/features/points.ts` (payload adapters), `server/routes/external.ts` and `extapi-spec.ts` (LT1),
`server/features/safety.ts` (live shares, alerts), `apps/mobile/src/lib/recording.ts` (new, `expo-location` background
task and `expo-task-manager`), `web/src/routes/PrivacyCenter.tsx` (active shares).

## API

LT1 endpoints; `POST /api/v1/live-shares`, `DELETE /api/v1/live-shares/:id`; open API operations for apps.

## Web

Start a share from `/safety` or the app; the circle's view at `/safety/<handle>`; privacy center listing.

## Privacy and abuse

Coercive tracking is the main risk: a share always shows on the sharer's screen (persistent notification in the app),
ends by itself, and can be stopped at any time without the circle being told why. No hidden mode.

## Costs

Point writes grow; staging table and nightly compaction already handle it.

## Plan

1. OwnTracks and Overland (LT1).
2. Live share and arrival alerts on the web with tracker points (LT3, LT4).
3. Background recording in the app (LT2).

## Acceptance tests

- Unit: an OwnTracks fixture payload lands as points with source `owntracks`; a share past `until` returns 410; a circle with city precision gets the city only.
- Browser: start a 1-hour share, open the circle's view in another session, stop the share, the view says it ended.

## Open questions

- [ ] App store review for background location: wording and justification.
