<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Rankings

3 Dec 2026 · Status: **Built** for countries, US states, US metros and world cities (`/places/best`,
`server/features/rankings.ts`, profiles in the data repository, your own weights); **backlog**: counties, towns and
neighbourhoods, explanations per place, and published rank history. Background: [open data › Rankings](../open-data.md#rankings)

## Problem

Rankings are computed, never picked by hand, and every part is shown. They stop at metros. With counties and towns
loaded ([place-model.md](place-model.md)) and living sections filled, people will want "best towns in Florida for a
family" or "best counties for remote work under $X rent".

## Users and jobs

- **Mover:** "Rank Florida towns by my weights: cost, hazards, internet, schools facts, climate."
- **Reader of a place page:** "Where does this place stand, and why?"

## Scope

**In:** levels `county` and `town` (within a state or the US) and `neighbourhood` (within a city); new criteria from
the topic PRDs (`fiber_share`, `nri_rating`, `fmr_2br`, `walkability_index`, `peak_frequency_min`…); filters (population
range, state, coast); a "why" panel per place; a yearly snapshot of each published profile's ranking; open API.

**Not in:** hand-placed entries, paid inputs, crime as a positive "safest" headline (crime can be a weighted part in a
profile, as today, but never a standalone "safest" or "most dangerous" list), school grades.

## What others do

Niche, US News and AreaVibes rank towns with fixed weights and opaque inputs; Nomad List ranks cities for remote workers. Ours are computed, with every part and weight shown and editable. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| RK1 | New levels | `rank({level: "county" | "town" | "neighbourhood", cc, region, city})` works with the same `score()`; places covering under half the weight listed apart (as today). |
| RK2 | New criteria | Each new criterion is defined in the data repository's `criteria/` with `from:` pointing at the app's claim, direction and freshness. |
| RK3 | Filters | Population range, region, coastal (from Wikidata or distance to coast), with the filter shown in the share URL. |
| RK4 | Why | Each ranked place opens its parts: value, normalised score, weight, source. |
| RK5 | Snapshots | On each data release, the published profiles' top 100 per level are kept as `ranking_snapshots` so "up 4 since last year" is true and checkable. |
| RK6 | Rank on place pages | Place pages show their rank in each published profile for their level (built for current levels) with a link to the full ranking. |
| RK7 | Performance | A town ranking of 32,000 places with 15 criteria returns in under 2 s cold, cached 10 minutes (as today). |

## Data sources

Every claim the app holds plus the data repository's researched criteria (CC0). Nothing new.

## Data model

`ranking_snapshots` (new, shared): `profile`, `level`, `scope`, `release`, `rank`, `place_id`, `score`, `parts` (jsonb).

## Code

`server/features/rankings.ts` (levels, filters, snapshots), `web/src/routes/BestPlaces.tsx` (level picker, filters),
data repository `criteria/us-living.yaml` (new criteria), `profiles/` (a "family" and a "car-free" profile, weights only).

## API

`GET /api/v1/public/rankings?level=town&region=US-FL&min_pop=5000&profile=…`; open API `getRanking` (exists for
current levels; add parameters).

## Web

Level and scope pickers, filters, a "why" drawer per row, rank change arrows from snapshots.

## Privacy and abuse

Rankings use place data only; community figures only above the minimum group size.

## Costs

Compute only; snapshots are small.

## Plan

1. Counties (RK1, RK2); 2. towns with filters and why (RK3, RK4); 3. snapshots (RK5); neighbourhoods.

## Acceptance tests

- Unit: `score()` with a new criterion flipped (lower is better) ranks a fixture correctly; a place with 40% coverage is listed apart; no profile in `profiles/` lists a "safest" headline.
- Browser: rank Florida towns with a custom weight on internet; open Vero Beach's why panel and see each part with a source.

## Open questions

- [ ] Do we publish neighbourhood rankings at all, given thin data? Proposed: only where 5+ neighbourhoods have 70% coverage.
