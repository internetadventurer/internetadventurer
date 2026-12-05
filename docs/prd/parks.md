<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Parks (every park in the world, the US in depth)

5 Dec 2026 · Status: **Partial**: park systems by country (`/places/parks`), US national parks (63, NPS), US state
parks (OpenStreetMap) and world national parks (Wikidata) exist as collections. · Feeds: [living-here.md](living-here.md),
[place-pages.md](place-pages.md)

## Problem

Parks are the most-asked "what's good here" after sights, and they're uneven: national parks are complete in the US,
state parks are an OpenStreetMap layer without official detail, local parks and gardens aren't ranked, and outside the
US we have national parks only.

## Requirements

| # | Requirement | Acceptance criteria |
|---|---|---|
| P1 | One canonical listing per park | Every park has a page (or a row on its system's page) with name, designation, managing authority, area, the official page, and where it sits (country, state, county, city). |
| P2 | US national parks in depth | All 63 national parks and the other NPS units, with entrance fees, passes, reservation rules, seasons and closures as published by NPS, the park's rules (pets, drones, camping), and the authority ladder for a citation inside the park (federal: the Central Violations Bureau). **Fees, passes, hours and alerts built 2026-12-05:** loaded from the NPS data API (`server/features/nps.ts`) for every NPS unit that matches a park we list by name within 60 km. Fees, passes and hours refresh weekly, alerts daily. Shown in a park page's Visiting section with the federal ticket route. Park rules (pets, drones, camping) and reservations are still to do. |
| P3 | US state parks | Every state park system: the official list from each state's parks agency, matched to OpenStreetMap shapes; fees and passes per state. |
| P4 | Local parks and gardens | County and city parks from official lists where published, else OpenStreetMap `leisure=park` and `garden`, ranked by size, designation and community visits; botanical gardens from Wikidata and BGCI where licensed. |
| P5 | Best parks of a place | Each city, county and state page shows its top 10 parks and gardens (with why) and opens to the top 100. |
| P6 | The world | National parks and equivalent systems for every country (Wikidata, WDPA where its licence allows link mode), then regional parks for countries with official open lists. |
| P7 | Tick off | Members see the parks they've visited, matched like Wonders, with progress per system. |

## Sources

- National Park Service data API and unit pages (US federal, public domain): store.
- State parks agencies: store researched values with the date read.
- OpenStreetMap: a layer (ODbL), never copied into the CC0 repository.
- Wikidata: store (CC0).
- WDPA (Protected Planet): licence forbids redistribution; link only.

## Phases

1. P2 complete for all 63 national parks; P3 for Florida and California.
2. P3 for every state; P4 and P5 for the US seeds.
3. P6 country by country.

## Tests

- Every national park lists an entrance fee or "no fee", with the NPS source and date.
- A city page shows at most 10 parks and a "show the top 100" control when there are more.
- No WDPA geometry is stored.
