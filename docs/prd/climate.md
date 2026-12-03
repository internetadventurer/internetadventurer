<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Climate

3 Dec 2026 · Status: **Partial**: climate normals are fetched from Open-Meteo and stored as `climate_normals` claims
(`server/features/seasons.ts`) for seasons, best time to go and weekend picks; US states carry heating and cooling
degree days and good-air days. Normals are not shown as a place fact. · Competitor research item 6:
[competitors.md](../research/competitors.md)

## Problem

People choose places by weather: "how hot in August, how much rain, how many sunny days". We already hold the numbers
and don't show them. BestPlaces and Nomad List lead with climate.

## Users and jobs

- **Mover:** "Vero Beach versus San Francisco: summer heat, humidity, winter lows, rain."
- **Traveller:** "Best month to go" (built), now with the numbers behind it.

## Scope

**In:** monthly normals (mean high and low, rain, rainy days, sunshine hours where available, humidity) on country,
region, county and city pages; a climate type (Köppen) from Wikidata where stated; extremes as published by NOAA for US
stations; compare two places; a "feels like a…" sentence only from data.

**Not in:** forecasts on place pages (weekend picks keep theirs), climate projections, our own climate scores.

## What others do

BestPlaces and Nomad List lead with climate; Wikivoyage has climate tables without sources per value; Weatherspark is rich but commercial. We show official normals with station and period. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| K1 | Show normals | A 12-month table and chart (with table alternative) on city, county, region and country pages, with the period (for example 1991–2020) and source. |
| K2 | US official normals | For US places, NOAA NCEI 1991–2020 normals from the nearest station within 30 km with complete data, naming the station; Open-Meteo otherwise. |
| K3 | Best time (built) | Keep; link each best month to the normals behind it. |
| K4 | Compare | `/places/compare` aligns two places' climate. |
| K5 | Units | Celsius and millimetres by default outside the US, Fahrenheit and inches for US readers (by the page's country), switchable. |
| K6 | Region and country | A region shows its largest three cities; a country its capital and largest three. |

## Data sources

| Source | Licence | Mode |
| --- | --- | --- |
| Open-Meteo historical (built) | CC BY 4.0 | store (as today) |
| NOAA NCEI U.S. Climate Normals 1991–2020 | US federal, public domain | store |
| Wikidata (Köppen, P2564) | CC0 | store |

## Data model

Existing `climate_normals` claims; add `qualifiers.station` and `qualifiers.period`; source `noaa-normals` for US.

## Code

`server/features/seasons.ts` (NOAA loader beside Open-Meteo); `web/src/components/place/Climate.tsx` (new);
`Place.tsx` section `climate`; `discover.ts` compare.

## API

`GET /api/v1/public/place/:slug/section/climate`; open API `getPlaceClimate`.

## Web

A compact chart of highs, lows and rain by month, the table below, the best months highlighted.

## Privacy and abuse

Public data.

## Costs

NOAA normals are a one-time download (a few hundred MB); Open-Meteo calls already budgeted.

## Plan

1. Show stored normals on city pages (K1, K3) — days of work.
2. NOAA for US places (K2); regions, countries, compare (K4, K6).

## Acceptance tests

- Unit: a place with normals returns 12 months with period and source; a US city prefers a NOAA station within 30 km.
- Browser: Vero Beach shows a climate chart and table, units in °F, switchable to °C.

## Open questions

- [ ] Station choice near coasts (beach versus inland airport): nearest, or same elevation band?
