<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: County pages

3 Dec 2026 · Status: **Backlog** (no `county` kind yet; see [place-model.md](place-model.md)) · Template:
[place-pages.md](place-pages.md) · Seed: Indian River County, Florida

## Problem

In much of the US the county runs what people deal with most: property appraisal and tax collection, sheriff,
elections, courts, roads, often water, trash and emergency management for unincorporated areas. There are no county
pages, so unincorporated residents have no page at all.

## Users and jobs

- **Resident of unincorporated land:** "I'm not in a city: who does my trash, water and policing?"
- **Buyer:** "Property tax millage, homestead exemption, flood and hurricane risk in this county."

## Scope

**In:** every US county and equivalent; towns in it; people, cost, utilities (shares), connectivity, hazards, safety
(sheriff, agency rates), schools (districts), representatives (commission districts), the county guide with
"unincorporated areas" called out; Spain provinces and Catalan comarques with lighter sections.

**Not in:** parcel data, court records.

## What others do

Census Reporter and Data USA have county pages (numbers only); county government sites have services but no comparison; Niche grades counties. Nobody joins county services with figures. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| K1 | Page | `/place/<county>` renders every county-level section from [place-pages.md](place-pages.md). |
| K2 | Towns | A list and map of incorporated places and CDPs, with population and the unincorporated share of population. |
| K3 | Unincorporated guide | The county guide marks topics that apply only outside cities ("Trash outside city limits: …"). |
| K4 | Constitutional offices | Sheriff, tax collector, property appraiser, clerk, supervisor of elections (Florida's elected county offices) appear as authority cards with sources. |
| K5 | Property tax | Millage rates by taxing authority from the archive (`rates[]`, unit `mills`), with the year. |
| K6 | Seed complete | Indian River County meets every `EXPECTED` topic before launch. |

## Data sources

Census (TIGER, Gazetteer, ACS), FEMA NRI county, FBI CDE (sheriff), NCES districts, the authorities archive
(`authorities/us-fl-indian-river.json`, to be researched), county open data where licensed.

## Data model

`places.kind = county` (place model M1); claims per topic PRD; `place_parents` for towns.

## Code

`server/features/reference-us.ts` (load); `Place.tsx` county template; `guide.ts` `EXPECTED.county` (new key) and
`levelOf()` returning `county`.

## API

Unchanged routes; `kind=county` in search and lists.

## Web

Breadcrumb, towns map, sections, guide link, address box scoped to the county.

## Privacy and abuse

Public data only.

## Costs

None beyond loaders.

## Plan

1. Indian River County end to end (K1–K6).
2. Florida and California counties; then all.

## Acceptance tests

- Unit: `guide.ts` returns `level: "county"` for a county and lists `EXPECTED.county` gaps; K4 offices appear for a Florida fixture.
- Browser: open Indian River County, see towns, the sheriff card, millage rates, hazards, and the guide link.

## Open questions

- [ ] Independent cities (Virginia) and consolidated city-counties (San Francisco): one page or two? Proposed: one page, with both kinds noted.
