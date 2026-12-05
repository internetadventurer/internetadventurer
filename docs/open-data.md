<img src="assets/banner-open-data.svg" alt="Open place research: Criteria, sourced values, rankings, moving, authorities and the atlas, from our own open data repository." width="100%" />

Our own place research lives in a separate repository,
[internetadventurer/data](https://github.com/internetadventurer/data) (public, CC0). Its built
release is bundled with each deploy and powers the parts of the site below. This page covers how the
release gets in, what each part does and where its code lives.

## What it feeds

| On the site | What it is | Code |
| --- | --- | --- |
| Place pages: **The atlas** | The canonical record: every fact from every source, by theme, each with its source and where it stands among peers | `server/features/canonical.ts`, `PlaceAtlas` |
| Place pages: **Researched facts** | The criteria researched for that level (tax, legal, cost, health, hazards, life on the road, company rules…), read or found, with their next check | `researchBlock` in `server/routes/reference.ts`, `ResearchFacts` |
| Place pages: **Who does what**, **How it works** | The authorities archive for the place and the jurisdictions above it; licences first | `server/features/authorities.ts`, `WhoDoesWhat`, `HowItWorks` |
| `/place/:slug/guide` | **Working with this place**: who handles what, ordered as a newcomer needs it (moving, home and utilities, property, taxes, work, safety, getting around, outdoors, family, records), nearest office first, with contacts, key facts and the topics still to find | `server/features/guide.ts`, `PlaceGuide.tsx` |
| `/places/street` | **Street lookup**: a US address to its state, county, city, tract and districts (US Census Geocoder), who serves it from the authorities archive, live answers from public services (FEMA flood zones first) and a link to the FCC map for internet providers. The address goes in a POST body and is never stored, logged or cached | `server/features/street.ts`, `StreetLookup.tsx` |
| `/places/best` | Best places to start fresh: rank countries, US states, US metros or world cities under a profile or your own weights | `server/features/rankings.ts`, `BestPlaces.tsx` |
| `/places/move` | Best places to move to from your passport and home, and your most-visited countries when signed in | `server/features/moving.ts`, `MovePlaces.tsx` |
| `/places/licences` | Driving, boating and pilot licences, paragliding, diving, residence: who does what, compared everywhere | `authorities.ts`, `Licences.tsx` |
| `/open/data/places`, `/open/source` | The coverage, the runs, the publishers and their terms, and the contributions page with the work to pick up | `server/routes/opendata.ts`, `OpenPlacesData.tsx`, `Open.tsx` |

## How the release gets in

```sh
cd ../data && uv run ia-data build             # check every file, write dist/ia-research.json (or ../internetadventurer-data)
cd ../internetadventurer && mise run opendata:pull  # gzip it into server/data/opendata.json.gz, date it in the manifest
```

Commit and deploy. On the next reference tick, `opendata.sync()` turns every value into a claim with source `research`.
It sets `qualifiers` to the source URL, publisher, `read` or `found`, the checked date, the run, its author and the next
check. US metro areas, which the reference doesn't load, are created as places of kind `metro`. A value the new release no
longer has is superseded and kept as history. The sync runs only when the release changes, or when more of its places
have arrived in the reference.

Criteria marked `from:` in the release (population, the World Bank indicators, UNESCO counts, published rankings) aren't
researched: rankings and the atlas read the app's own claims for them. That is how a ranking uses every source we have.
Criteria that `inherit` let a city use its country's value, marked as the country's, never as its own.

## Rankings

`rank({ profile, level, cc, weights })` scores the places of a level on every criterion with data. Each criterion is
normalised from 0 (worst of those shown) to 1 (best), and flipped where lower is better. A group's weight is shared among
its criteria. A missing value is skipped, and a place with less than half the weight covered is listed apart. A value
every place inherits from the same parent is dropped, because it tells them apart in nothing. Results are cached for 10
minutes per profile, level and weights. The pure `score()` is shared with the tests.

## The world's best

`/worlds-best` ranks the places of every open collection (wonders, World Heritage, national parks, gardens, museums,
landmarks and the Wikidata sets) into one list, served by `GET /api/v1/public/worlds-best` in pages of 100 to the top
2,000 (`server/features/worlds-best.ts`). The method is simple on purpose, so anyone can check it:

1. Each collection keeps its own order: its curated rank, or for a Wikidata set its notability (the number of Wikipedia
   editions about the place, the rank the set was fetched with).
2. The collections take turns, the canonical lists first (the wonders, the 50 greatest, UNESCO World Heritage, national
   parks), then the broader open sets.
3. A place in several collections counts once, under the first that names it.

Every row says which collection it came from, and each collection names its source. Members see which they've been to,
matched the same way as Wonders (`server/features/collections.ts`).

## Moving

`suggest({ passports, home, profile, weights, userId })` starts from the fresh-start ranking of countries. It then adds:

- getting in with the best of your passports (`relations/visa.json`, Passport Index data, MIT);
- prices compared with home (the World Bank price level);
- a shared language (the Factbook list);
- distance, and the time difference from longitude.

Signed in, it also compares each country with the countries you've checked in most. Every part carries its own
explanation.

## Discover, and the way back

- **Members** suggest a researched fact on a place page. It needs its `https://` source and lands as a pending
  `community` claim with `qualifiers.criterion`.
- **Editors** can press **Discover** on a place page. The model searches the web (with the `web_search` tool, metered
  against the AI cap at `ai.web_search_usd_per_1000`) for the place's missing criteria and for who handles its licences.
  Every finding is a pending `research` claim, marked `found`, for review in Admin › Places. Values without an https
  source, from a link-only publisher or of the wrong type are dropped, with the reason. Discover runs at most once a day
  per place.
- **Admin › Research export** (`GET /api/v1/admin/opendata/export`) writes accepted suggestions and findings as a run
  file in the data repository's format. Commit it to `runs/` there, and the next release carries them for everyone.
  Authority leads Discover found come from `GET /api/v1/admin/opendata/authority-leads`, for adding to `authorities/` by
  hand.
- **The queue** (`GET /api/v1/admin/opendata/queue`) lists every missing, found-only or overdue value. It is the same list
  as `uv run ia-data queue`, and it is what a research batch works through.

## Endpoints

| Endpoint | What it returns |
| --- | --- |
| `GET /api/v1/public/opendata` | Version, totals, coverage, criteria, groups, profiles, runs, publishers, the visa source, licence topics |
| `GET /api/v1/public/opendata/download` | The whole release (CC0) |
| `GET /api/v1/public/rankings?profile=&level=&cc=&w.<group>=` | A ranking, each place with its parts, values and sources |
| `GET /api/v1/public/moving?passport=&home=&profile=&history=1&w.<factor>=` | Suggestions, each with its parts |
| `GET /api/v1/public/licences`, `/licences/:topic` | Topics, and one topic everywhere with the laws behind it |
| `GET /api/v1/public/place/:slug/canonical` | One place's canonical record |
| `POST /api/v1/public/street` `{ address }` | The street lookup's answer (never cached) |
| `GET /api/v1/public/place/:slug/guide` | One place's guide: sections of who does what with contacts, key facts, ranks and gaps |
| `GET /api/v1/public/canonical/countries` | The atlas: every country's canonical record |
| `GET /api/v1/public/contribute` | The contributions page: repositories, work to pick up, research by author, members' impact |
| `/api/v1/admin/opendata` (+ `/sync`, `/queue`, `/export`, `/discover/:id`, `/authority-leads`) | Editors' tools |

Tests: `tests/opendata.test.ts`. The data repository has its own (`uv run pytest`).

Read next: [The data repository's contributing guide](https://github.com/internetadventurer/data/blob/main/CONTRIBUTING.md) ·
[Releasing the open data](../ops/docs/release-open-data.md) ·
[Architecture](architecture.md) · [The API](api.md)
