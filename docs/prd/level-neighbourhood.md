<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Neighbourhood pages

3 Dec 2026 · Status: **Partial** (neighbourhoods with 3+ Wikipedia articles load from Wikidata with Who's On First
outlines where licensed, compare, best neighbourhoods, fun facts; no living sections, no seasons) · Template:
[place-pages.md](place-pages.md) · Seeds: San Francisco's neighbourhoods, Barcelona's districts and barris

## Problem

Neighbourhoods are where people choose to live within a city, and where the street lookup should land. They have
pages for culture and comparison, but nothing on utilities, internet, hazards, schools, safety or people.

## Users and jobs

- **Mover in a city:** "Mission or Sunset: rent, internet, flood, schools, transit."
- **Traveller:** "Which neighbourhood to stay in."

## Scope

**In:** living sections at neighbourhood level, computed from tracts and block groups that fall inside the outline
(area-weighted where they straddle); official neighbourhoods where the city publishes them openly (DataSF Analysis
Neighborhoods, Barcelona barris) as outlines; seasons (when the community goes, the spec's "not yet"); the street
lookup naming the neighbourhood.

**Not in:** neighbourhoods drawn by us; crime pins.

## What others do

Niche and NeighborhoodScout grade neighbourhoods from modelled data; Hoodmaps (link-only) crowdsources labels; Zillow and Redfin show listing-led pages. We use official outlines and tract figures with the method shown. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| N1 | Official outlines | Where a city publishes neighbourhood boundaries under an open licence, load them as `place_shapes` (source the city), matched to Wikidata items by name. |
| N2 | Statistics by tract | People, cost (rent, home value), connectivity, hazards from tracts and block groups intersecting the outline, area-weighted, with the method stated. |
| N3 | Seasons | When the community visits (built for cities) shows on neighbourhood pages, above the minimum group size. |
| N4 | Point to neighbourhood | The street lookup names the neighbourhood whose outline contains the point. |
| N5 | Compare | `/places/compare` aligns the new sections for two neighbourhoods. |

## Data sources

DataSF (PDDL, confirm), Open Data BCN (CC BY 4.0), Who's On First (built), Census ACS by tract and block group (public domain).

## Data model

Claims per neighbourhood with `qualifiers.method = "area-weighted tracts"` and the tract list; outlines in `place_shapes`.

## Code

`ops/jobs/us/tract_to_neighbourhood.py` (weights); `server/features/reference.ts` (official outlines loader);
`street.ts` `ourPlaces()` (N4); `Place.tsx` neighbourhood template; `seasons.ts` (N3).

## API

Unchanged; sections lazy.

## Web

Neighbourhood template with the new sections and a method note.

## Privacy and abuse

Aggregates only; small counts as "fewer than 5".

## Costs

Small.

## Plan

1. San Francisco official neighbourhoods and tract weights (N1, N2, N4).
2. Seasons (N3), compare (N5); Barcelona.

## Acceptance tests

- Unit: a tract half inside an outline contributes half its population; a lookup point inside the Mission returns the Mission.
- Browser: compare two SF neighbourhoods and see rent, internet and flood side by side.

## Open questions

- [ ] Vero Beach has few named neighbourhoods with Wikidata items: show tracts instead? Proposed: no pages; the lookup names the tract.
