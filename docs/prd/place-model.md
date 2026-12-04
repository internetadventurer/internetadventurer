<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Places at every level, worldwide (the model, canonical paths, every admin level, boundaries)

4 Dec 2026 · Status: **Backlog, phase 1 next** (decided 4 Dec 2026: the world at the US's depth, a canonical path per language through every admin level) · Depends on: [claims-and-sources.md](claims-and-sources.md) · Feeds: every level PRD

## The world model (decided 4 Dec 2026)

The site is not about the US. Every named place in the world, down to its neighbourhoods, gets one canonical page with
a clean path that walks its hierarchy, and the same depth the US has today. The US requirements below (M1–M10) become
the first country profile of this model, not its edge.

**Decisions (the founder, 4 Dec 2026):** the path holds **every admin level** the place sits in; each UI language
gets **its own path**, in that language's names; the hierarchy and names come from **Who's On First**, with Wikidata
ids; Overture is used to match and cross-reference only (its divisions are ODbL, so we don't store them, as before).

### Paths

```
/places/detail/united-states-of-america/california/san-francisco-county/san-francisco/south-of-market   English
/es/places/detail/estados-unidos/california/condado-de-san-francisco/san-francisco/south-of-market       Spanish
/places/detail/spain/catalonia/barcelona-province/barcelonès/barcelona/el-raval                          English
```

| ID | Requirement | Acceptance |
| --- | --- | --- |
| P1 | The path is the hierarchy | Segments are the place's Who's On First ancestors in order, from country down (country, dependency, region, macrocounty, county, localadmin, locality, borough, macrohood, neighbourhood, microhood), skipping levels the place doesn't have. A place with no WOF record uses its Wikidata P131 chain. |
| P2 | One path per language | English is unprefixed; every other UI language is prefixed with its code (`/es`, `/ca`, `/fr`, `/de`). Each segment is the place's name in that language (WOF `name:<lang>_x_preferred`, else Wikidata label, else the English name). The path sets the page's language. |
| P3 | Slugs | Lower case, spaces and punctuation to `-`; Latin letters keep accents (`barcelonès`), other scripts are kept as letters (UTF-8 in the URL). |
| P4 | Clashes | A child whose slug equals its parent's (San Francisco county and city) gives the parent its level word (`san-francisco-county`, in each language). Two siblings with one slug both get the next distinguishing ancestor, else the WOF id (`springfield-85940195`). |
| P5 | Stable forever | Every path a place ever had stays in `place_paths` and answers 301 to the current one. `/place/<slug>` (today's pages) answers 301 to the English path. |
| P6 | Search engines | Each page names its canonical path and `hreflang` alternates for every language; the sitemap lists every language's path. |
| P7 | Every level is a page | Each segment of the path is itself a page, with its children listed (the breadcrumb is the path). |

### World depth

| ID | Requirement | Acceptance |
| --- | --- | --- |
| W1 | Every admin level | Countries, regions and counties (and each country's equivalents) for the whole world from WOF, with Wikidata ids and population where WOF or Wikidata has it. |
| W2 | Every town | Every WOF locality with a Wikidata item or population, worldwide, in phases by population. |
| W3 | Neighbourhoods | Every WOF neighbourhood, macrohood and microhood, worldwide. |
| W4 | Same sections everywhere | A place page shows the same sections in every country; a section with no source for that country says so and links what exists, never hides that the US has more. Global sources first (World Bank, Wikidata, OSM-derived counts by link, Copernicus, WHO, UNESCO), then each country's statistics office through the data repository. |
| W5 | Street lookup outside the US | The lookup takes any address; global providers (geocoder, flood and hazard maps, transit) answer everywhere, country providers where they exist. |

### Phases

1. **Paths for what we have:** `place_paths` for every current place (countries, regions, cities, neighbourhoods), built
   from WOF hierarchies with missing ancestors (counties and the like) created as pages; routes; 301 from `/place/<slug>`;
   hreflang and sitemap (P1–P7).
2. **Every admin level and town:** W1, then W2 by population (100,000+, 10,000+, then all).
3. **Neighbourhoods everywhere** (W3), and the US profile below (M1–M10).
4. **World depth** section by section (W4, W5).

### What the live data showed (4 Dec 2026)

- WOF's English names aren't always the ones we want in a path: the US is "United States" (the founder's path says
  `united-states-of-america`) and the Community of Madrid's preferred English name is "Madrid Community". Names for a
  path come from an Admin mapping first (`place_path_name`, preset for the US), then WOF's preferred name per language.
- The same name repeats down a chain: San Francisco is a county and a city; Madrid is a macroregion (in Spanish), a
  province (`region` in WOF) and a city. Level words (P4) come from an Admin mapping by country and placetype (Spain:
  `macroregion` → "community"/"comunidad", `region` → "province"/"provincia"; US: `county` → "county"/"condado").
  French and German names often carry the level already ("Province de Madrid", "Provinz Madrid") and need none.
- Wikidata's WOF links (P6766) can point at the wrong level: Q5756 (Community of Madrid) links to the province record
  85682783, and both WOF records cite Q5756. Matching goes by WOF id first; a shared Wikidata id never merges two levels.
- Country and large region records carry their full outline (tens of MB; Spain's didn't load in 40 s). Ancestors are
  fetched once, with a long timeout, by a scheduled job, and their names, placetype, hierarchy and Wikidata id cached
  in a small table; pages never fetch WOF.
- Some neighbourhoods have no WOF id on Wikidata (Malasaña, Q2521757): their path uses the Wikidata P131 chain (P1).
- Colloquial names become redirecting aliases: SoMa's preferred name is "South of Market"; "SOMA" answers 301 to it.

### Data model (paths)

- `places.kind` gains the WOF placetypes above (`county`, `localadmin`, `borough`, `macrohood`, `microhood` …).
- `place_paths` (new, shared): `place_id`, `lang`, `path` (unique), `current` (bool), `since`. Primary key `(lang, path)`.
- `place_ids` scheme `wof` holds each place's WOF id (already used for outlines).

## Problem

The place reference knows countries, regions, cities of 100,000 or more, neighbourhoods and famous streets
(`server/features/reference.ts`, `places.kind`). The founder's seed places show the gaps:

| Seed | Level | Loaded today? |
| --- | --- | --- |
| Florida, California | region | yes |
| Indian River County | county | **no**: there is no `county` kind |
| Vero Beach (about 17,000 people) | city | **no**: below the 100,000 cut in `loadCities` |
| San Francisco | city | yes |
| A street in Vero Beach | street | **no**: only streets with 5+ Wikipedia articles load |
| Barcelona, Catalonia, Spain | city, region, country | yes; comarca and province levels no |

Boundaries come only from Who's On First, and only where the geometry's own licence allows. The US has a complete,
public-domain set (Census TIGER/Line) we don't use.

## Users and jobs

- **Someone moving to a small town:** "Show me Vero Beach and Indian River County, not just Miami."
- **A member with history in small places:** "My check-ins in Sebastian should roll up to a real county page."
- **The street lookup:** "Given a point, name the state, county, city (or unincorporated area), tract and districts."

## Scope

**In:** a `county` kind (US counties and equivalents; Spain's provinces and comarques; other countries' second-level
divisions from Wikidata later); every US incorporated place and census-designated place; ZCTAs as a lookup layer (not
pages); TIGER boundaries for US levels; a stable id scheme; a hierarchy that allows a city in two counties.

**Not in:** pages for every street in the US (streets are looked up, not paged; see [level-street.md](level-street.md));
parcels; non-US towns under 100,000 beyond the Spain seed.

## What others do

- **Census Reporter / Data USA:** a page for every census geography, including counties, places and tracts. Dry, but complete.
- **City-Data:** every town, heavy on forum content and ads.
- **Niche:** every town and ZIP, with grades.
- We match their coverage and add sources and links per fact.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| M1 | `county` kind | `places.kind` accepts `county`; a county's parent is its region; a city's `parent_id` is its county when it lies in one, else its region. Existing city pages keep their slugs. |
| M2 | Every US county | 3,144 counties and equivalents (incl. DC, Virginia's independent cities as counties, Alaska boroughs and census areas), from the Census Gazetteer, matched to Wikidata (P882 FIPS code). |
| M3 | Every US town | Every incorporated place and census-designated place (about 32,000) loads as `city` with `qualifiers.place_class` (`incorporated` or `cdp`), population from ACS 5-year, matched to Wikidata by GNIS/FIPS (P590, P774). Pages render for all; sitemaps include places over 1,000 people. |
| M4 | Multi-county places | A city in several counties lists them all (`place_parents`), with the share of population in each from Census relationship files. |
| M5 | Unincorporated areas | A point outside any incorporated place resolves to "unincorporated <county>" and, where present, its CDP; never to a wrong city. |
| M6 | Boundaries | TIGER/Line (public domain) for states, counties, places, county subdivisions, tracts, block groups, ZCTAs, school districts, congressional and state legislative districts, loaded as layers ([claims-and-sources.md](claims-and-sources.md)). Outlines for pages are simplified copies in `place_shapes` with `source_id = 'census-tiger'`. |
| M7 | Stable ids | Places keep Wikidata ids where they have one. A US place without a Wikidata item gets `us:place:<GEOID>`; a county `us:county:<GEOID>`. `place_ids` keeps `fips`, `geoid`, `gnis`. |
| M8 | Spain levels | Provinces (`es-…` ISO 3166-2) and comarques of Catalonia load as `county` from Wikidata and Idescat, with outlines from IGN/ICGC where the licence allows (CC BY 4.0). |
| M9 | Refresh | Yearly for TIGER and Gazetteer (new vintage each autumn); ACS population yearly (December release). A place whose GEOID disappears is marked `retired`, never deleted. |
| M10 | Check-ins roll up | Members' venues get `county` like they get regions today (`server/geo/where.ts`), offline, from the county layer; the Atlas gains a county level for US members. |

## Data sources

| Source | What | Licence | Mode |
| --- | --- | --- | --- |
| Census TIGER/Line Shapefiles | boundaries for every census geography | US federal work, public domain | store |
| Census Gazetteer files | names, GEOIDs, land and water area, internal points | public domain | store |
| ACS 5-year (api.census.gov) | population, the rest in [demographics.md](demographics.md) | public domain | store |
| Census relationship files | place-to-county shares | public domain | store |
| Wikidata | identity, links, notable facts | CC0 | store |
| IGN / ICGC / Idescat (Spain) | provinces, comarques, municipalities | CC BY 4.0 | store |
| Who's On First | neighbourhoods (unchanged) | per geometry source | store where allowed |

## Data model

- `places.kind`: add `county`. Migration `drizzle/00xx_county_kind.sql` (new; never edit an applied one) adds the
  value and an index `(kind, cc, parent_id)`.
- `place_parents` (new, shared): `place_id`, `parent_id`, `share` (0–1), `source_id`, `as_of`; primary key `(place_id, parent_id)`.
- `place_ids`: new schemes `geoid`, `fips`, `gnis`, `ine` (Spain), `idescat`.
- Claims added per place: `land_area_km2`, `water_area_km2`, `place_class`, `incorporated` (bool), `county_seat` (bool).
- Layers (R2): `census-states`, `census-counties`, `census-places`, `census-cousubs`, `census-tracts`,
  `census-blockgroups`, `census-zcta`, `census-schooldistricts` ([schools.md](schools.md)), `census-cd`, `census-sldu`,
  `census-sldl` ([representatives.md](representatives.md)).

## Code

| Change | File |
| --- | --- |
| Load job: download TIGER and Gazetteer, write GeoParquet per state, simplified outlines, area claims | `ops/jobs/us/tiger_to_r2.py` (new), `mise run data:tiger` |
| Loader: counties and towns into `places`, Wikidata match, parents | `server/features/reference-us.ts` (new), called from `reference.ts` `tick()` |
| Offline county for venues | `server/geo/where.ts` (county from the layer), `server/features/atlas.ts` |
| Page kinds | `server/routes/reference.ts` (`kind` filters), `web/src/routes/Place.tsx` (county template) |
| Spain | `server/features/reference-es.ts` (new), see [spain-catalonia.md](spain-catalonia.md) |

## API

No new routes. `GET /api/v1/public/place/:slug` serves counties and towns; `GET /api/v1/public/places/world` and the
search index (`server/features/search.ts`) include them, towns ranked by population so "Vero" finds Vero Beach.

## Web

- County pages and small-town pages use the level templates ([level-county.md](level-county.md), [level-city.md](level-city.md)).
- Breadcrumbs show the county: United States › Florida › Indian River County › Vero Beach.
- Search shows the place class: "Vero Beach, city in Indian River County, FL"; "Vero Beach South, census-designated place".

## Privacy and abuse

Public data only. Members' roll-ups stay private; county counts on community pages follow the minimum group size.

## Costs

TIGER for the whole US as GeoParquet is roughly 6–10 GB; simplified outlines for pages are under 1 GB in Postgres
`place_shapes` only for places that have pages viewed (load on first view, kept 180 days, as today). Wikidata matching
runs inside the existing reference tick budget.

## Plan

1. County kind, Florida and California counties, Indian River County page (M1, M2 for two states, M6 counties).
2. Every US county and every town in Florida and California (M3, M4, M5); Vero Beach page live.
3. All states; tracts, ZCTAs and districts as lookup layers (M6).
4. Spain provinces and comarques (M8).

## Acceptance tests

**Unit**
- `reference-us.test.ts`: fixture Gazetteer rows for Indian River County (GEOID 12061) and Vero Beach (its place
  GEOID, copied from the Gazetteer into `tests/fixtures/us/`, not typed from memory) produce a county under Florida and a city under the county, with `place_class = incorporated`; Vero Beach South
  loads as `cdp`; a town in two counties gets two `place_parents` rows whose shares sum to 1.
- `where.test.ts`: a venue point in unincorporated Indian River County gets county 12061 and no city.
- `layers.test.ts`: the county layer returns 12061 for a point on Ocean Drive, Vero Beach.

**Browser**
- `places.spec.ts`: search "Vero", open Vero Beach, see the breadcrumb with Indian River County, open the county page,
  see Vero Beach among its towns.

## Open questions

- [ ] Do CDPs get full pages or only lookup? Proposed: pages, marked "census-designated place, not a city government".
- [ ] Sitemaps: 32,000 towns at once, or ramp by population to watch crawl budget?
- [ ] Second-level divisions for every other country (Wikidata P150): when, and with which outlines?
