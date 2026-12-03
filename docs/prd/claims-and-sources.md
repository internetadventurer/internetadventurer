<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Every claim sourced (claims, layers and the source registry)

3 Dec 2026 · Status: **Partial** (claims, source levels and link checks are built; area layers, live claims and the
completeness check are backlog) · Read first: [Architecture › Defensible first and the place reference](../architecture.md#14-defensible-first)

Every other place PRD in this folder depends on this one. It says how a fact gets onto a page, how it says where it
came from, and how a source that forbids storing is shown without being stored.

## Problem

The place reference already keeps one row per source statement (`claims`) with licence, retrieval date and history.
That works for facts about a place (population of Vero Beach). It does not work for three things the new pages need:

1. **Facts about an area that crosses places.** A flood zone, an electric service territory, a school attendance
   zone or a census tract does not line up with a city. Asking "who supplies power at this point" is a spatial lookup,
   not a claim on a place.
2. **Facts we may show but not keep.** Some sources allow display with a link but not caching. Today they can only be
   a reference card (`link`). The `live` level exists in Admin › Sources, but no feature fetches and renders a value
   live with its attribution.
3. **Proving completeness.** The founder's rule is "every claim sourced". Nothing fails a build when a section renders
   a value with no source, or a source with no licence entry.

## Users and jobs

| User | Job |
| --- | --- |
| Reader of a place page | "Where does this number come from, how old is it, and can I check it?" |
| Editor | "Which sources feed this page, which are stale, which broke?" |
| Contributor (data repository) | "Can I cite this publisher, and in which mode?" |
| Developer (API) | "Give me the value and its provenance in one response." |

## Scope

**In:** a layer registry for area data; point-in-area lookups; `live` values with attribution; one provenance shape
on every value the API and pages return; a completeness test; one registry of sources shared by app and data repository.

**Not in:** changing how existing claims are stored; paid sources (never); scraping any `link` source.

## What others do

- **Wikipedia/Wikidata:** a reference per statement, ranks, history. We already copy this model.
- **Census Reporter, Data USA:** a source line per table, no per-value history.
- **Zillow, Niche, AreaVibes:** scores with a methods page, rarely a source per figure. Our edge is the per-value source.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| S1 | One provenance shape | Every value the place API returns carries `source {id, name, url, licence, mode}`, `as_of`, `retrieved_at` and, when derived, `method`. A value without it fails `tests/provenance.test.ts`. |
| S2 | Layer registry | Each area dataset (flood zones, utility territories, school districts, tracts…) is one entry in `server/features/layers.ts`: id, source id, licence, mode, geometry kind, refresh cadence, coverage (countries, states), storage path. |
| S3 | Point lookup | `layers.at(lat, lng, ids[])` returns, for each layer, the features containing the point (or the nearest within the layer's radius), with provenance. p95 under 800 ms for 12 layers in one US county, warm. |
| S4 | Area summary | `layers.summary(placeId, layerId)` returns what share of a place's area or population each feature covers (for "62% of Vero Beach is served by Florida Power & Light"). Precomputed by the job that loads the layer, stored as claims with `qualifiers.layer`. |
| S5 | Live values | A source at level `live` is fetched on view through `server/features/live.ts` with a timeout (3 s), a per-source rate limit and an in-memory cache no longer than the source's terms allow (default 0). The page shows the value, the attribution and a link back. Nothing is written to Postgres, R2 or logs. |
| S6 | Link values | A source at level `link` renders a reference card: what it covers, the deep link, last link check. Never a value. |
| S7 | Shared source registry | Every source id used by the app exists in the data repository's `sources.yaml` or in `server/features/sources.ts`, with licence and mode; `mise run check` fails on an unknown id. |
| S8 | Licence decides mode | A layer whose source mode is `link` cannot be loaded (the loader refuses); a `live` source cannot be written by any loader. |
| S9 | Staleness | Each layer and criterion has a freshness rule; a stale value shows "checked <date>, due for a check" and joins the research queue. |
| S13 | Report a stale value | Every value's provenance popover has "Report a stale or wrong value", which files a pending `community` claim or a research-queue item (competitor research item 5: dated values are our clearest edge). |
| S10 | Earlier values | Superseded area summaries keep history exactly like claims (`superseded_at`). |
| S11 | Sources panel | `SourcesPanel` lists every source used on the page, grouped by section, with licence, mode and date; it is generated from the response, never hand-written. |
| S12 | Public registry | `/data` and `/legal` list every layer and live source with what we keep, generated from the registry (`web/src/lib/dataflows.ts` reads `/api/v1/public/layers`). |

## Data sources

This PRD adds no source of its own. It is the frame each topic PRD fills in. Modes are the existing three:

| Mode | Kept | Shown | Example |
| --- | --- | --- | --- |
| `store` | yes, with history | yes | Census TIGER, FEMA NRI, EIA, NCES |
| `live` | never (cache ≤ the source's terms, default none) | yes, on view, attributed | a source whose terms allow display only |
| `link` | never | a card and a deep link | Walk Score, Numbeo, Google |

## Data model

- **Layers live in R2, not Postgres.** Large polygon sets (tracts, flood zones, utility territories) go to
  `layers/<layer>/<release>/state=<ST>/part-*.parquet` as GeoParquet, sorted along a Hilbert curve, the same way
  `fsqos.ts` reads Foursquare open places. Neon has no PostGIS and must not grow by gigabytes.
- **`layer_releases`** (new, shared, server-owned): `layer_id`, `release`, `source_id`, `licence`, `retrieved_at`,
  `rows`, `bytes`, `bbox`, `path`, `status` (`loading | live | retired`), `notes`. Primary key `(layer_id, release)`.
- **Area summaries are claims.** `property` names the layer topic (`electric_provider_share`, `flood_zone_share`),
  `value` is `[{feature_id, name, share}]`, `qualifiers.layer` and `qualifiers.release` point back.
- **`layers/latest.json`** in R2 maps each layer to its live release, like `places/fsq-os/latest.json`.

## API

| Route | What |
| --- | --- |
| `GET /api/v1/public/layers` | the registry: every layer and live source with licence, mode, coverage, release, freshness |
| `GET /api/v1/public/layers/:id` | one layer's metadata and its release history |
| `GET /api/v1/admin/layers` · `POST /api/v1/admin/layers/:id/release` | editors: status, promote or retire a release |

Point lookups are not a public route of their own; the street lookup's `PROVIDERS` (`server/features/street.ts`) call
`layers.at()` ([street-lookup.md](street-lookup.md)), and place pages read area summaries.

## Web

- `web/src/components/SourcesPanel.tsx`: read provenance from every section of the response (S11).
- `web/src/components/Provenance.tsx` (new): the small "source · date" line under any value, with a popover for
  licence, mode and earlier values. Used by every new section.
- `web/src/components/LiveValue.tsx` (new): renders a `live` value with its attribution and a "shown live, not kept" note.
- Admin › Sources gets a Layers tab (`web/src/routes/Admin.tsx`): releases, sizes, status, last error.

## Privacy and abuse

- Point lookups never write the point anywhere (see [street-lookup.md](street-lookup.md)).
- Live fetches send only what the source needs (a point or an id), never a member id, with our generic User-Agent.
- A live source that fails returns "not available right now", never a cached copy we're not allowed to keep.

## Costs

- R2: a national set of US layers is about 15–25 GB of GeoParquet. At R2's storage price that is a few dollars a month;
  reads are free of egress. Budget line: "layers" under Admin › Costs.
- DuckDB lookups run in the existing points function (`api/v1/points.ts` pattern), so no new service.

## Plan

1. `layers.ts` registry, `layer_releases` table, `Provenance` component, provenance test (S1, S2, S7, S11).
2. DuckDB point lookup over one layer (TIGER counties) behind the street lookup (S3).
3. Area summaries written as claims by load jobs (S4, S10).
4. `live.ts` with the first live source; `/data` and `/legal` from the registry (S5, S12).

## Acceptance tests

**Unit** (`apps/site/tests/`)
- `provenance.test.ts`: walk the JSON of `/api/v1/public/place/:slug` for a seeded country, state, county, city,
  neighbourhood and street; every leaf value under a section has a `source` with `licence` and `mode`.
- `layers.test.ts`: a fixture GeoParquet of three polygons; `at()` returns the right feature for inside, edge and
  outside points; a `link` source refuses to load; a `live` source is never written (spy on `db().execute` and R2 put).
- `sources-registry.test.ts`: every `sourceId` in `claims` seeds and every layer exists in the shared registry.

**Browser** (`apps/site/e2e/`)
- `places.spec.ts`: open a city page, open the Sources panel, see each section's sources with licence; open a value's
  provenance popover and see its earlier values.

## Open questions

- [ ] DuckDB spatial in a Vercel function: confirm cold start and memory with the spatial extension loaded.
- [ ] Should area summaries be computed in the load job (Python, ops) or in the app (DuckDB)? Proposed: the job.
- [ ] Do we publish layer releases in the open data dumps when the licence allows (most US federal layers are public domain)?
