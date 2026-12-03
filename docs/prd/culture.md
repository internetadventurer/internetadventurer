<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Culture, heritage and things to do

3 Dec 2026 · Status: **Built** for the core (UNESCO in full, park systems, trails, Michelin stars, awards, best-of
lists as links, landmarks, museums, famous streets: [the world spec](../specs/world.md)); **backlog**: seasons on
neighbourhood and place pages, events and festivals, libraries and public culture for small towns, and replacing the
frozen Factbook's culture fields.

## Problem

Culture is our strongest section for big places and empty for small towns: Vero Beach has a museum, a theatre, a
lagoon and beaches that matter to residents, and few Wikidata items with three Wikipedia articles. Seasons stop at the
city level.

## Users and jobs

- **Traveller:** "What's worth seeing, and when are the festivals?"
- **Resident:** "Libraries, parks, museums and the beach near me."

## Scope

**In:** lower notability thresholds for small US towns (any Wikidata item of the cultural types inside the town);
public libraries (IMLS), parks (state and local from open data and OSM tags via Overpass as tags only), beaches; annual
festivals from Wikidata (recurring events, P837/P2257); seasons on neighbourhood and place pages; Spain: Barcelona's
cultural equipment from Open Data BCN.

**Not in:** event ticketing, copied guide texts, provider photos.

## What others do

Atlas Obscura (link-only), Wikivoyage and Time Out cover big places well and small towns poorly; Google Maps lists everything but stores nothing for us to use. We go deep on open records for every town. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| CU1 | Small-town culture | Towns under 100,000 list every Wikidata museum, theatre, library, park, beach and landmark inside them (sitelinks ≥ 0), typed through `place_type`. |
| CU2 | Libraries | Public library systems and branches from the IMLS Public Libraries Survey on town and county pages, with hours links (never stored hours). |
| CU3 | Festivals | Recurring events with their usual month on city pages and in "best time". |
| CU4 | Seasons everywhere | When the community visits shows on neighbourhood and place pages (spec's "not yet"), above the minimum group size. |
| CU5 | Factbook successor | Country culture fields keep "as of February 2026 (final edition)" and gain maintained sources where open (UNESCO counts built, Wikidata). |

## Data sources

Wikidata (CC0), IMLS Public Libraries Survey (public domain), OpenStreetMap tags through Overpass (ODbL; tags read, not
stored as geometry, as today), Open Data BCN (CC BY 4.0), UNESCO (link, facts as today).

## Data model

No new tables; more places of kind `place` and claims `usual_month` for events; `designations` unchanged.

## Code

`server/features/reference.ts` (`loadLocal` threshold by town size), `server/features/culture-us.ts` (new: IMLS),
`seasons.ts` (CU4), `PlaceLocal.tsx` (groups).

## API

Unchanged routes; more items in `local`.

## Web

`PlaceLocal` groups gain Libraries and Events.

## Privacy and abuse

Community seasons stay aggregated with the minimum group size.

## Costs

Wikidata queries grow with towns; run them in the existing tick budget, county by county.

## Plan

1. CU1 and CU2 for Florida and California towns; 2. CU4; 3. CU3, CU5, Barcelona.

## Acceptance tests

- Unit: a town of 17,000 with a museum item of 0 sitelinks lists it; a library branch from an IMLS fixture appears with a link and no hours.
- Browser: Vero Beach shows museums, libraries, beaches and parks.

## Open questions

- [ ] OSM beaches and parks without Wikidata items: list by name from tags, or skip? Proposed: list, credited ODbL, no geometry kept.
