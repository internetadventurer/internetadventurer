<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Living here (the best of a place, and how to live well there)

5 Dec 2026 · Status: **Backlog** · Extends: [place-pages.md](place-pages.md), [place-guide.md](place-guide.md),
[authorities.md](authorities.md), [utilities.md](utilities.md), [culture.md](culture.md), the level PRDs ·
Uses: [parks.md](parks.md), [events.md](events.md) · Research: [two journeys](../research/journeys.md)

## Problem

A place page tells you facts about a place. It doesn't yet answer the two questions people actually bring: what's the
best of this place, and how do I live well here (or visit without getting it wrong)? Those answers exist, scattered over
official sites, Wikidata and OpenStreetMap, and nobody puts them in one sourced, drill-down view from country to
neighbourhood.

## Users and jobs

- **Visitor:** "I'm in Lisbon for a week: what's worth seeing, what are the customs, which holidays close things?"
- **Newcomer:** "I moved to Vero Beach: who do I vote with, who supplies power and internet, where's the nearest big
  grocery chain, and who do I call about a parking ticket?"
- **Resident:** "Which parks and gardens near me are the best, and what's on this season that's official, not an ad?"

## The canonical page, at every level

One canonical page per country, state or region, county, city and neighbourhood (`/place/<slug>`, already the URL), with
a breadcrumb up and a list of the places one level down (drill-down). The sections a level shows, in this order:

1. **The best of here:** the top 10 things to see (from the world's best, collections, UNESCO, Wikidata notability and
   community visit counts above the minimum group size), the best parks and gardens ([parks.md](parks.md)), and the
   best-rated restaurants by explorers who've been (community counts and public best-of lists only: no stored reviews,
   no paid data). Each list opens to its top 100 and links out to the fullest list a publisher keeps.
2. **When to go and what's on:** official annual or quarterly events, public holidays and signature celebrations
   ([events.md](events.md)), and the community's seasons.
3. **Living well here:** the newcomer and resident guide ([place-guide.md](place-guide.md)), grouped as below.
4. **Who to call:** the authority ladder for problems (below).
5. **Facts and rankings:** what place pages show today.
6. **Where this comes from:** every source used on the page.

## Requirements

| # | Requirement | Acceptance criteria |
|---|---|---|
| L1 | Drill-down | Every canonical page lists the places one level down with a one-line summary each, and a breadcrumb up; a neighbourhood links to its city, county, state and country. |
| L2 | The best of here | Up to 10 sights, 10 parks and gardens and 10 places to eat, each with why it's listed and its source; "show the top 100" where there are more; links out go to the publisher's full list, not its first page. **Built 2026-12-05 for sights, parks and gardens, and starred restaurants** (`server/features/best-here.ts`): places inside the page (descendants, or within reach for a city or smaller), ranked by World Heritage, then Wikipedia language editions; each list pages to the top 100 and on to 2,000. Community favourites stay in their own section until enough explorers have been. |
| L3 | Civic basics | Voting: the election office for the level, how to register, and the next election date, from the official site. Postal: the postal operator and how addresses and post codes work. Both on country, state and city pages. |
| L4 | Home services | Electricity, gas, water, sewer, trash and internet providers ([utilities.md](utilities.md), [connectivity.md](connectivity.md)), each with a share of area or population and a source. |
| L5 | Everyday supplies | The main grocery, pharmacy and hardware chains by number of stores in the area, from OpenStreetMap brand tags (counts computed from the layer at run time, ODbL attribution shown; never copied into the CC0 data repository). |
| L6 | Customs and procedures | For countries (and regions where they differ): tipping, greetings, dress at religious sites, shop hours and Sunday closing, tap water, driving side and licence rules for visitors, emergency numbers. Every line from an official or government tourism source, with the date checked. |
| L7 | The authority ladder | For a problem type, who to contact at each level from neighbourhood to national, with how to resolve: a parking or speeding ticket (city, county, state, and federal land such as a US national park, where it's the federal court, not the state), noise and city ordinances, a business complaint (consumer protection office, ombudsman), a licence problem, a civil dispute (small claims). Each rung names the authority, its official page and the time limit if one is published. |
| L8 | Sources of authority | Each guide section ends with the official sources it rests on (statute, ordinance, agency page), linked. |
| L9 | Same data everywhere | The web page, the public API and the open data files carry the same values ([place-pages.md](place-pages.md) G8). |
| L10 | Honest gaps | A section with no researched data says "not researched yet" and links to how to contribute; nothing is filled from a model's memory. |

## Data and sources

| Data | Source | Mode |
|---|---|---|
| Sights, parks, notability | Wikidata (CC0), UNESCO, national park services, OpenStreetMap (ODbL, layer) | store (Wikidata, government), layer (OSM) |
| Election offices, postal | Official election and postal sites | store as researched claims |
| Providers | EIA, FCC, state commissions; OpenStreetMap | store / layer |
| Chains | OpenStreetMap `brand:wikidata` tags, joined to Wikidata for names | layer, counts at run time |
| Customs | Government tourism and foreign-ministry visitor pages | store as researched claims |
| Authority ladder | Courts, agencies, consumer protection offices, park services | store in the authorities archive |
| Restaurants | Community counts, public best-of lists (link only), Michelin and awards (link only) | counts stored; lists link out |

Research runs in the data repository with the run-researcher and source-checker agents: every value carries its URL,
the date read, and `status: read` only when the page shows it ([research methods](../research-methods.md)).

## Phases

1. US seeds (Florida, Indian River County, Vero Beach; California, San Francisco) complete for L1-L8.
2. Every US state; every country at national level for L3, L6 and L7.
3. Spain, Catalonia and Barcelona; then the 50 most visited cities by members.

## Tests

- A seed city page shows every section, each value with a provenance line.
- The authority ladder for "speeding ticket" at a US national park names the federal court (Central Violations Bureau)
  and not the state.
- A section with no data shows "not researched yet".
- Chain counts carry the ODbL attribution and are absent from the data repository.

## Open questions

- Restaurants: is a community-count ranking enough, or should members be able to save a private "best of" per city?
- How far below the county do authority ladders go outside the US?
