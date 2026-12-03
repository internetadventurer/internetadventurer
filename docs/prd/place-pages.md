<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Place pages, the most complete geo view at every level

3 Dec 2026 · Status: **Partial** (pages exist for country, region, city of 100,000+, neighbourhood, famous street and
notable place; county, small towns, the home and safety sections, and the completeness meter are backlog) ·
Spec today: [The world](../specs/world.md)

## Problem

The founder's rule: a place page is the most complete geo view of that place, at every level, and every claim on it is
sourced. Today's pages are strong on culture, heritage, rankings and researched criteria
(`web/src/routes/Place.tsx`: `PlaceAtlas`, `ResearchFacts`, `WhoDoesWhat`, `PlaceWorld`, `PlaceLocal`, `BestTime`).
They say nothing about living there day to day (power, water, trash, internet, schools, safety, flood risk,
representatives), and nothing tells an editor how complete a page is.

## Users and jobs

| User | Job |
| --- | --- |
| Someone moving | "Everything I need to decide and to settle in, in one place, with who to call." |
| Traveller | "What's here, when to go, how to get around, is it safe." |
| Member | "My history here, my progress, my photos (only me)." |
| Editor and contributor | "What's missing on this page, and where do I add it?" |

## Scope

**In:** one section order per level; new sections (Home and utilities, Connectivity, Safety, Hazards, Schools,
Representatives, Transit, Cost, People) fed by the topic PRDs; a completeness meter; the "Working with this place"
guide link ([place-guide.md](place-guide.md)); the street lookup entry ([street-lookup.md](street-lookup.md)).

**Not in:** reviews, ratings or user comments on places; hotel or flight prices; ads.

## What others do

- **Wikivoyage:** great "get in, get around, stay safe" prose, no data and sparse sources.
- **Niche, AreaVibes, BestPlaces:** grades for schools, crime and cost; methods vague; heavy ads.
- **Census Reporter:** sourced numbers, no practical help.
- **Our position:** practical sections with named providers and contacts, numbers with sources, no grades we can't explain.

More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| G1 | Section order by level | The page renders sections in the order in the table below for its kind; a section with no data is hidden for readers and shown as a gap to editors. |
| G2 | Every value sourced | Each rendered value has a `Provenance` line ([claims-and-sources.md](claims-and-sources.md) S1). |
| G3 | Completeness meter | Editors (and `?gaps=1`) see a meter: sections filled / expected for the level, with each missing item linking to where it's added (a data repository file, a criterion, a layer). Public readers never see "missing". |
| G4 | Guide link | City, county and state pages show "Working with <place>" linking to `/place/<slug>/guide`. |
| G5 | Street lookup entry | US pages at state, county and city level show an address box that opens `/places/street` (built) scoped to that place ([street-lookup.md](street-lookup.md)). |
| G6 | Fast | First contentful paint under 1.5 s on a cold CDN hit for a prerendered country or state page; sections below the fold load lazily, one request each. |
| G7 | Never stored providers | Hours, provider photos, reviews and editorial copy are never stored (unchanged rule); live-mode values follow S5. |
| G8 | Same data, every surface | The web page, `GET /api/v1/public/place/:slug` and the open API's `GET /open/places/{slug}` return the same sections and provenance. |
| G9 | Section anchors | Each section has a stable anchor (`#utilities`, `#safety`…) so the guide, the lookup and search can deep-link. |
| G10 | Accessible | Every chart has a table alternative; every map has a text list of what it shows; axe finds no serious issues. |

**Section order** (✓ = shown at that level; sections come from the PRD named):

| Section | Country | Region | County | City | Neighbourhood | Street | PRD |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | --- |
| Summary and key facts | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | this |
| Map and what's inside | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | built |
| Your history here (members) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | built |
| People | ✓ | ✓ | ✓ | ✓ | ✓ | | [demographics.md](demographics.md) |
| Cost of living | ✓ | ✓ | ✓ | ✓ | ✓ | | [cost-of-living.md](cost-of-living.md) |
| Home and utilities | | ✓ (who regulates) | ✓ | ✓ | ✓ | ✓ | [utilities.md](utilities.md) |
| Internet and mobile | ✓ (national) | ✓ | ✓ | ✓ | ✓ | ✓ | [connectivity.md](connectivity.md) |
| Safety | ✓ | ✓ | ✓ | ✓ | ✓ | | [safety.md](safety.md) |
| Hazards and flood | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | [hazards.md](hazards.md) |
| Schools | | ✓ | ✓ | ✓ | ✓ | ✓ | [schools.md](schools.md) |
| Representatives | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | [representatives.md](representatives.md) |
| Climate and best time | ✓ | ✓ | ✓ | ✓ | | | [climate.md](climate.md) |
| Getting around | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | [transit.md](transit.md) |
| Culture, heritage, parks, lists | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | [culture.md](culture.md) |
| Rankings | ✓ | ✓ | ✓ | ✓ | ✓ | | [rankings.md](rankings.md) |
| Who does what and how it works | ✓ | ✓ | ✓ | ✓ | | | [authorities.md](authorities.md) |
| Sources | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | [claims-and-sources.md](claims-and-sources.md) |

## Data sources

Each section's PRD lists its own. This PRD adds none.

## Data model

- `server/features/completeness.ts` (new): `EXPECTED[level]` lists the items each section should have
  (`electric_provider`, `water_provider`, `trash_collector`, `flood_zone_share`, `school_district`…), shared with
  `guide.ts` `EXPECTED` so there is one list. Output: `{section, have, expected, missing: [{item, how_to_add}]}`.
- Completeness per place is cached as a claim `completeness` (source `ia`, method in qualifiers), so `/open/data/places`
  can chart coverage by level and state.

## API

| Route | What |
| --- | --- |
| `GET /api/v1/public/place/:slug` | unchanged shape plus `sections[]` (id, title, has_data) |
| `GET /api/v1/public/place/:slug/section/:id` | one section's data with provenance (lazy load) |
| `GET /api/v1/public/place/:slug/completeness` | the meter; public, but the UI shows it only to editors |

The open API (`server/features/extapi-spec.ts`) gains `getPlaceSection` so SDKs and MCP get the same data.

## Web

| Component | Change |
| --- | --- |
| `web/src/routes/Place.tsx` | render from `sections[]` in order; lazy-load each with `section/:id` |
| `web/src/components/place/` (new folder) | `Utilities.tsx`, `Connectivity.tsx`, `Safety.tsx`, `Hazards.tsx`, `Schools.tsx`, `Representatives.tsx`, `Transit.tsx`, `Cost.tsx`, `People.tsx`, `Completeness.tsx`, `AddressBox.tsx` |
| `web/src/components/SourcesPanel.tsx` | grouped by section |

## Privacy and abuse

Public pages hold no member data except the signed-in member's own (unchanged). The completeness meter names gaps,
never people.

## Costs

Lazy sections add requests but each is CDN-cached (`cdn(c, 3600)`); place data changes at most daily.

## Plan

1. Section framework, lazy sections, `Provenance`, completeness meter (G1–G3, G8, G9).
2. Sections as each topic PRD lands, seed places first (Vero Beach, Indian River County, Florida, San Francisco, California).
3. Every US state and county; then Spain seeds.

## Acceptance tests

**Unit**
- `place-sections.test.ts`: for each kind, the section ids come back in the table's order; a section without data has
  `has_data: false`; `completeness` counts match `EXPECTED`.
- `provenance.test.ts` (shared): every section of the seed pages passes.

**Browser**
- `places.spec.ts`: Vero Beach shows Home and utilities, Internet and mobile, Hazards and flood, Schools,
  Representatives; each value has a source line; the Sources panel lists them; axe passes; a reader never sees "missing";
  an editor with `?gaps=1` sees the meter.

## Open questions

- [ ] Do we show a section header with "no data yet" to readers in seed places, to invite contributions? Proposed: no; editors only.
- [ ] Prerender every US county page, or only on first view?
