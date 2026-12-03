<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Published export schema and portable legacy

3 Dec 2026 · Status: **Partial**: the account export (ZIP of every table as JSON Lines, GeoJSON and KML of check-ins and
saved places, CSV, GPX, a PDF) is built. A published, versioned schema, a round-trip import and a legacy hand-over are
backlog (vision rank 3, roadmap Later). Competitor research item 7.

## Problem

Every lost history (Timeline, Zenly, City Guide) argues for an export that another tool can open without us. Our ZIP
is complete but undocumented and not re-importable.

## Users and jobs

- **Member:** "If you disappear, my history still works elsewhere."
- **Developer:** "Read an Internet Adventurer export with a documented schema."
- **Family:** "Hand my history to someone I choose when I'm gone."

## Scope

**In:** a published schema (`schema.internetadventurer.com/export/v1`): GeoJSON for places, visits and points (with
properties for source and provenance), ActivityStreams 2.0 for check-ins and journeys (Arrive and Note with Place),
JSON Schema files; a manifest; round-trip import; a legacy contact who can request the export after verified death or
long inactivity.

**Not in:** importing other people's exports into your account as your own; a proprietary format.

## What others do

Google Takeout (rich, undocumented, changing shapes), Swarm's data export (CSV/JSON, no schema), Dawarich (open export). None publishes a versioned schema with a round-trip test. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| X1 | Schema | JSON Schema files in `docs/schema/export/v1/` (public, CC0) for every file in the export; the export's `manifest.json` names the version. |
| X2 | Round trip | Importing an export into a fresh account reproduces places, check-ins, visits, trips edits, lists, circles definitions (not members), privacy zones and points; a test compares counts and hashes. |
| X3 | Open formats | Places and points as GeoJSON; check-ins as ActivityStreams `Arrive` with `location`; trips as GeoJSON FeatureCollections with properties. |
| X4 | Provenance kept | Every record carries `source`, `import_id`, `received_at`. |
| X5 | Legacy contact | A member names a contact and a waiting period (6–24 months of inactivity); after it, the contact gets a link to request the export, which the member can cancel by signing in; nothing else is shared. |
| X6 | Third-party data | Data whose source forbids redistribution (Foursquare venue details beyond the member's own, Strava) is exported only to the member, never to the legacy contact unless the source allows. |

## Data sources

The member's own data.

## Data model

`legacy_contacts` (server-owned): `user_id`, `email` (sealed), `wait_months`, `requested_at`, `cancelled_at`.

## Code

`server/features/archive.ts` (manifest, formats), `server/features/imports.ts` (kind `ia_export`),
`docs/schema/export/v1/*.json` (outside this folder; a separate change), `web/src/routes/Account.tsx` (legacy).

## API

`GET /api/v1/account/export` (exists) with `?schema=v1`; open API `exportAll` documents the schema URL.

## Web

Account › Export explains the schema; Account › Legacy sets a contact.

## Privacy and abuse

Legacy requests are verified by email, delayed, and cancellable; the member is notified at every step.

## Costs

None notable.

## Plan

1. Schema and manifest (X1, X3, X4); 2. round-trip import (X2); 3. legacy (X5, X6).

## Acceptance tests

- Unit: `export-roundtrip.test.ts` exports a seeded member, imports into a new one, and compares counts and content hashes per table; every file validates against its schema.
- Browser: download the export, open the manifest link, see the schema version.

## Open questions

- [ ] Verification of death: rely on inactivity only? Proposed: inactivity plus the member's own waiting period.
