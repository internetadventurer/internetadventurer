<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Getting around (transit, walkability, airports)

3 Dec 2026 · Status: **Backlog** (countries show Factbook airports, railways and roads; US states have large-hub
airport counts and mean commute; neighbourhood compare mentions transit from Wikidata items) · Sources:
[US address data research](../research/us-address-data.md) section 10; competitor research item 19

## Problem

"Can I live here without a car?" Walk Score is the habit, and its terms forbid caching (`link` in `sources.yaml`). Open
data can answer most of it: transit agencies and frequency from GTFS feeds, walkability from EPA, nearby essentials from
OSM and Overture, airports from open records.

## Users and jobs

- **Mover without a car:** "Buses near here, how often, and can I walk to groceries?"
- **Traveller:** "How do I get from the airport to the city?"

## Scope

**In:** transit agencies serving a place, stops within 800 m of the centre (or of the point), routes and peak
frequency (from GTFS feeds in bulk); EPA National Walkability Index by block group, rolled up; walking-distance counts
(groceries, pharmacies, parks, schools, transit stops) from OSM and Overture with what is not counted; nearest airports
with scheduled service; commute mode and time (ACS); Barcelona: TMB and FGC GTFS, Bicing.

**Not in:** trip planning or live departures on place pages (Transitland live only for members' own places later),
Walk Score values, ride-hail prices.

## What others do

Walk Score (link only), Google Maps and Citymapper (trip planning), Transitland (feeds, limited free plan). We publish open, explained counts and frequencies. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| T1 | Agencies | City and county pages list agencies whose feed bounding box covers the place and with stops inside it, with a link to each feed's site. |
| T2 | Frequency | Stops within 800 m of the place centre (or of a lookup point), routes and the best weekday peak frequency, from the latest feed version, dated. |
| T3 | Walkability | EPA index for block groups, population-weighted to tract and place, labelled with its 2021 vintage. |
| T4 | Walking counts | Counts within a 10-minute walk (800 m straight line, stated) of groceries, pharmacies, parks, schools and stops, from OSM tags and Overture categories, with "what we count" and "what we miss". |
| T5 | Airports | The two nearest airports with scheduled passenger service (OurAirports, public domain) and distance. |
| T6 | Licence per feed | A feed is used only if its licence (Mobility Database catalog) allows derived facts; otherwise the agency is linked. |

## Data sources

| Source | Licence | Mode |
| --- | --- | --- |
| Mobility Database catalog (`feeds_v2.csv`) | catalog CC0; each feed its own terms | store derived facts per feed licence |
| GTFS feeds | per feed | store derived facts or link |
| EPA National Walkability Index | CC0 | store |
| OpenStreetMap (Overpass, tags) / Overture places | ODbL / CDLA or ODbL per theme | counts only, credited |
| OurAirports | public domain | store |
| Transitland v2 | free Explorer plan, non-commercial, 5,000 requests a month, attribution | live, members' own places only, later |
| Walk Score | link only | link |

## Data model

Claims: `transit_agencies`, `stops_800m`, `peak_frequency_min`, `walkability_index`, `walk_counts`, `nearest_airports`.
Layer tables in R2: `gtfs-stops` (per feed release), `epa-walkability` (block groups).

## Code

`ops/jobs/transit/gtfs.py` (new: quarterly, Mobility Database feeds by bounding box, stops and frequencies),
`ops/jobs/us/walkability.py`, `server/features/transit.ts` (providers `transit`, `walkability`; `forPlace`),
`web/src/components/place/Transit.tsx`.

## API

`GET /api/v1/public/place/:slug/section/transit`; street lookup group "Getting around"; open API `getPlaceTransit`.

## Web

Agencies, a stop count and frequency line, walkability with its scale explained, walking counts with the "what we
miss" note, airports.

## Privacy and abuse

Public data. Lookup points are not kept.

## Costs

GTFS for the US and Spain seeds fits in a few GB; quarterly job.

## Plan

1. EPA walkability and airports nationwide (T3, T5).
2. GTFS for Florida, California and Barcelona (T1, T2, T6).
3. Walking counts (T4).

## Acceptance tests

- Unit: a fixture feed with stops at 300 m and 1,200 m counts one; a feed with a `link`-only licence yields a link, no counts; walkability roll-up weights by population.
- Browser: San Francisco shows agencies with peak frequency; Vero Beach shows its bus agency or "no fixed-route transit found" with the source.

## Open questions

- [ ] Overture or OSM for walking counts? Proposed: Overture places (category tree), OSM for parks.
