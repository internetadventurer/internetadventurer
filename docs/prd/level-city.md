<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: City and town pages

3 Dec 2026 · Status: **Partial** (cities of 100,000+ have pages with culture, neighbourhoods, lists, climate and the
guide; small towns, utilities, connectivity, hazards, schools, safety and representatives are backlog) · Template:
[place-pages.md](place-pages.md) · Seeds: Vero Beach, San Francisco, Barcelona

## Problem

The city page is the most visited level and the one where daily life is decided. Today it is a travel page. It must
also be the place to decide whether to live there, and every US town needs one, not just large cities.

## Users and jobs

- **Mover:** "Is Vero Beach right for me: cost, hazards, schools, internet, who runs what."
- **Traveller:** "What's here, when to go, how to get around."

## Scope

**In:** every US incorporated place and CDP ([place-model.md](place-model.md)); world cities of 100,000+ (built);
every section at city level; neighbourhood list and compare (built); the city guide; the address box.

**Not in:** business listings beyond notable places; reviews.

## What others do

Niche, AreaVibes, City-Data and BestPlaces have every US town, with grades and ads; Census Reporter has every town's numbers; Wikivoyage has travel prose. We combine sourced numbers, providers and contacts. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| CT1 | Small towns | Every US town has a page with at least people, cost, hazards, utilities, connectivity, schools, representatives and its county link. |
| CT2 | Seeds complete | Vero Beach and San Francisco show every city-level section with sources and full `EXPECTED.city` guide coverage. |
| CT3 | Consolidated city-county | San Francisco renders as one page for city and county, with both roles in the guide. |
| CT4 | Neighbourhoods | Cities with loaded neighbourhoods show a map and list (built) and a "compare two" link (built). |
| CT5 | Barcelona | Barcelona shows Open Data BCN figures by district where licensed, and its guide covers the city's topics. |
| CT6 | Address box | US cities show the street lookup box scoped to the city. |

## Data sources

All topic PRDs' city-level sources; Wikidata; Open Data BCN (CC BY 4.0) for Barcelona.

## Data model

No new tables; town pages come from the place model.

## Code

`Place.tsx` city template ordering from `sections[]`; `reference-us.ts`; `guide.ts` `EXPECTED.city` (built).

## API

Unchanged; sections lazy.

## Web

Summary, sections, guide link, address box, neighbourhood map.

## Privacy and abuse

Public data; members' own history section only for themselves.

## Costs

Page count grows to ~32,000 US towns; CDN-cached sections, prerender only the largest.

## Plan

1. Vero Beach and San Francisco to full depth (CT2, CT3, CT6).
2. Every Florida and California town (CT1); then all states.
3. Barcelona (CT5).

## Acceptance tests

- Unit: provenance test passes for Vero Beach and San Francisco; San Francisco returns one place with both `city` and `county` roles.
- Browser: Vero Beach page shows every city-level section and the address box; the guide covers trash, water, electricity, internet, police, fire.

## Open questions

- [ ] Which towns are prerendered? Proposed: over 50,000 people and every seed.
