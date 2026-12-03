<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Our open place index and the cross-id concordance

3 Dec 2026 · Status: **Partial**: Foursquare open places are held in our bucket as Parquet and read by DuckDB
(`server/features/fsqos.ts`, `ops/jobs/places/fsq_os_to_r2.py`); OSM search, Wikidata ids and `place_ids` exist.
Overture places, GERS ids and the concordance across sources are backlog (vision Data, Now and Next; competitor research item 18).

## Problem

A visit resolved to "Foursquare id X" is fragile if that id changes or the source closes. The vision: each resolved
place carries every foreign id (OSM, Overture GERS, Foursquare, Wikidata) and a snapshot, so history stays readable.

## Users and jobs

- **Member:** "My places stay right whatever happens upstream."
- **Developer:** "Map your place id to OSM, Overture and Wikidata."

## Scope

**In:** Overture places held in R2 like Foursquare's; GERS ids as the key; a concordance table for places members have
visited (not the whole world); a snapshot (name, category, point) on each check-in and visit; nightly matching with
confidence and reason; open API lookup by any id.

**Not in:** a global conflated database of every place (too costly); OSM geometry storage (ODbL share-alike).

## What others do

Overture (GERS, bulk), Foursquare OS Places (Apache 2.0), Wikidata (identifiers hub). Nobody ties them to personal history.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| PI1 | Overture held | Monthly job copies Overture places to `places/overture/<release>/` as by-id and by-country Parquet (the `fsqos` layout). |
| PI2 | Concordance | `place_concordance` links each visited place to GERS, Foursquare, OSM and Wikidata ids with method and confidence; recomputed when a release changes. |
| PI3 | Snapshots | Each check-in and visit stores the place snapshot at the time (name, category, lat, lng, source). |
| PI4 | Redirects | When a release merges or removes a place, the concordance follows Overture's and Foursquare's change files (`deltas.parquet`). |
| PI5 | Licences | Overture themes' licences (ODbL for those including OSM, CDLA-Permissive for others) recorded per field; ODbL-derived fields not mixed into CC0 dumps. |

## Data sources

Overture Maps (per theme licences), Foursquare OS Places (Apache 2.0), OSM (ODbL; ids only), Wikidata (CC0).

## Data model

`place_concordance` (shared): `place_key`, `scheme`, `value`, `method`, `confidence`, `release`, `at`.
`checkins.snapshot`, `visits.snapshot` (jsonb, member tables).

## Code

`ops/jobs/places/overture_to_r2.py` (new), `server/features/overture.ts` (new, DuckDB like `fsqos.ts`),
`server/features/concordance.ts` (new), `server/features/visits.ts` (snapshots).

## API

`GET /api/external/v1/open/ids/{scheme}/{value}` returns every known id.

## Web

My place page lists every id with links (P8 in the check-ins PRD, extended).

## Privacy and abuse

Concordance covers places, not members; which places members visited is not published unless above the minimum group size.

## Costs

Overture places is tens of GB; R2 storage a few dollars a month.

## Plan

1. PI3 snapshots; 2. PI1; 3. PI2, PI4; 4. PI5 audit.

## Acceptance tests

- Unit: a fixture merge in `deltas.parquet` moves a concordance row to the new id; a snapshot survives deleting the source place.
- Browser: a my-place page shows GERS, Foursquare, OSM and Wikidata ids.

## Open questions

- [ ] Which Overture themes do we need beyond places? Proposed: places only.
