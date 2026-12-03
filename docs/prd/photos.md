<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Photos

3 Dec 2026 · Status: **Built** for the library (`/photos`), Immich and PhotoPrism links, uploads and Google Photos via
Takeout (time, GPS, hash and a small thumbnail only), duplicates, memories, search through Immich, provenance
([location spec](../specs/location.md)). **Backlog:** photos as visit witnesses, GPS stripping audit for anything
public, place pages' open photos, and on-device faces (later, decided).

## Problem

Photos are the richest witness of where someone was, and the riskiest to publish. Polarsteps' 2026 incident came partly
from photo metadata (competitor research item 3). Place pages also lack open-licensed photos.

## Users and jobs

- **Member:** "My photos fill the gaps in my history, and nothing leaks their GPS."
- **Reader:** "See what a place looks like, with credit."

## Scope

**In:** photos as witnesses ([multi-witness-merge.md](multi-witness-merge.md)); an audit that every published image
(journeys, newsletter, profile) has EXIF stripped; open-licensed photos on place pages from Wikimedia Commons (via
Wikidata P18 and Commons categories) with author and licence; "a photo with GPS and no check-in proposes one" as a
member-approved suggestion.

**Not in:** storing provider photos (Foursquare, Google), face recognition on our servers, AI labels without the switch.

## What others do

Google Photos and Apple Photos place photos on a map privately; Polarsteps publishes trip photos (its 2026 incident involved metadata); Immich and PhotoPrism self-host. We link libraries, keep thumbnails only and strip anything public. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| PH1 | Strip on publish | Every image served on a public URL is re-encoded without metadata; a test scans published fixtures for EXIF, XMP and GPS blocks. |
| PH2 | Commons on place pages | Up to 6 Commons images per place, with author, licence and link, fetched by Wikidata and cached (thumbnails only, licence permitting), never ODbL or unlicensed. |
| PH3 | Suggest check-ins | A photo with GPS on a day without a check-in near it proposes one in Account › Suggestions; nothing changes until accepted. |
| PH4 | Witnesses | Photos link to visits (MW1). |

## Data sources

The member's libraries (built); Wikimedia Commons (CC BY, CC BY-SA, CC0, public domain; attribution per file).

## Data model

`site_images` (exists: one image per Wikidata id) grows to several with `author`, `licence`, `source_url`.

## Code

`server/features/photos.ts` (suggestions), `server/features/publishing.ts` (strip check), `server/features/reference.ts`
(Commons loader), `web/src/components/place/Gallery.tsx` (new).

## API

`GET /api/v1/public/place/:slug/section/photos`; suggestions in `GET /api/v1/proposals` (exists for apps; add `kind: photo`).

## Web

A small gallery with credits on place pages; suggestions list on Account.

## Privacy and abuse

PH1 is a release gate; Commons images are public works with credits.

## Costs

Thumbnails on R2 within the existing budget.

## Plan

1. PH1 audit; 2. PH2; 3. PH3 and PH4.

## Acceptance tests

- Unit: a published journey image fixture carries no EXIF; a Commons file without a licence is skipped.
- Browser: Vero Beach shows Commons photos with author and licence.

## Open questions

- [ ] CC BY-SA images on our pages: fine as displayed with attribution; confirm no share-alike obligation on the page text.
