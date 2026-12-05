<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: History import sources

3 Dec 2026 · Status: **Partial**: Foursquare/Swarm sync with push; Google Takeout `Records.json`, phone `Timeline.json`,
Semantic Location History, GPX, KML, GeoJSON, CSV, Arc; Google saved lists; Strava; Immich, PhotoPrism, photo uploads and
Google Photos via Takeout ([location spec](../specs/location.md)). Backlog: a named rescue path for Google Timeline,
rescue-grade Foursquare import, Strava terms compliance, more sources. Competitor research items 1, 2, 17:
[competitors.md](../research/competitors.md).

## Problem

Import is the front door and the vision's ranks 1 and 2. Three things changed in 2025–2026: Google moved Timeline onto
each phone and people lost years; Strava's API terms now forbid showing a user's data to others and using it in AI;
Swarm added trips. Importers that work aren't enough: people need a guided rescue, and we must honour each source's terms.

## Users and jobs

- **Google Timeline user:** "I have exports from two phones and an old Takeout. Merge them, no duplicates."
- **Long-time Swarm user:** "Import everything, including photos and trips, before anything changes."
- **Strava user:** "Bring my routes in, and don't break Strava's rules."

## Scope

**In:** `/import/google-timeline` rescue page (every export shape explained, with screenshots and steps per phone OS);
merging several Timeline exports with overlap detection; rescue-grade Foursquare import (export file plus the member's
own token, places resolved against the held Foursquare open places release); Strava compliance; Swarm trips parity;
new file sources: Apple Health workout routes (GPX inside the export), Garmin and Polar GPX/FIT, Life360 and OwnTracks
history files, Snapchat "My Data" location history, Facebook/Instagram location history exports; per-source provenance.

**Not in:** scraping any service; logging in to a service with the member's password.

## What others do

Dawarich imports Google, OwnTracks and GPX; Polarsteps and Been import little; Google Timeline lives only on the phone now. Strava's 2024 and 2026 terms limit what any app may show or feed to AI. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| H1 | Timeline rescue page | One page detects the file shape (existing detection in `web/src/lib/importers.ts`), explains what each shape holds and lacks, and links each phone's export steps. |
| H2 | Merge exports | Two Timeline exports overlapping in time import as one history: points within 30 s and 50 m dedupe; the import preview shows "n days overlap, kept once". |
| H3 | Foursquare rescue | **Built (check-ins and liked places), 2026-12-05.** Account › Import your Foursquare export reads the zip Foursquare sends (zip64 included) or its `checkinsN.json` files in the browser, sending only check-ins and liked places. Check-ins keep Foursquare's ids, so ones the sync already holds are never doubled or overwritten. Each new venue gets a snapshot: its name, where the phone was (marked approximate) and its country. Removing the import takes back only what it added. Tested on a real 108,535-check-in export: read in about a second, imported in about 9 seconds locally, and a second run added nothing. Still to do: tips, photos (the export's `pix/` folder), passive visits, and matching venues to open places for category and address. The export has no category or address; it does have the position the phone reported. |
| H4 | Strava terms | Strava-sourced points and activities are visible only to their owner: excluded from AI drafts (`ai.ts`, `story.ts`), community aggregates (`trust.ts` views), public journeys (`publishing.ts`), circles' views and federation. A test proves each exclusion. Strava access tier confirmed in writing before any wider use. |
| H5 | Swarm trips | Swarm's trips (added September 2026) import as the member's trips with source `swarm`, alongside inferred trips, never merged silently. |
| H6 | New file sources | Apple Health export (workout routes), FIT files, OwnTracks recorder JSON, Life360 export, Snapchat and Meta location history: each a detector and parser in `web/src/lib/importers.ts`, previewed, batched as today. |
| H7 | Provenance | Every imported point and visit records source, import id, the device or app when the file says, and import time (built for points; extend to visits and check-ins). |
| H8 | Resume and remove | As today: batches resume; removing an import hides its data at once and purges nightly. |

## Data sources

The member's own files and accounts. Terms that bind us: Strava API agreement (2024, 2026), Foursquare developer
terms (a legal reading is a vision prerequisite), Google Takeout (the member's own data).

## Data model

`imports.kind` gains `foursquare_export`, `apple_health`, `fit`, `owntracks`, `life360`, `snapchat`, `meta`;
`visits.source` and `checkins.source` (exists for `ia_` and Foursquare) gain the import id. A `source_rules` map in
`server/features/sources.ts` lists per-source restrictions (`owner_only`, `no_ai`, `no_federation`) read by every
feature that publishes or aggregates.

## Code

`web/src/lib/importers.ts` (detectors), `server/features/imports.ts` (kinds), `server/features/strava.ts` and a new
`server/features/source-rules.ts` (H4), `server/sync/` (Swarm trips), `web/src/routes/ImportTimeline.tsx` (new, H1).

## API

`POST /api/v1/imports` (exists) with new kinds; open API exports carry `source` on every record.

## Web

The rescue page; import cards per source on Account › Import; Strava data marked "only you see this (Strava's rules)".

## Privacy and abuse

Files are parsed in the browser; only points and minimal fields are sent. Owner-only rules enforced on the server.

## Costs

Storage grows with points (R2 Parquet, as today).

## Plan

1. Strava compliance (H4) — first, it is a legal risk.
2. Timeline rescue page and merge (H1, H2).
3. Foursquare rescue (H3) after the legal reading; Swarm trips (H5).
4. New file sources (H6).

## Acceptance tests

- Unit: `source-rules.test.ts`: a Strava point never appears in a circle preview, a published journey, a community count or an AI prompt builder's input; `imports.test.ts`: two overlapping Timeline fixtures dedupe.
- Browser: drop two Timeline files on the rescue page, see the overlap line, import, see one history.

## Open questions

- [ ] Strava: does the June 2026 subscription rule apply to our tier?
- [ ] Foursquare: legal reading of stored check-ins and mixing with ODbL data (vision prerequisite).
