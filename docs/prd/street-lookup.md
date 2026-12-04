<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Street lookup (type a US address, see everything about it; nothing kept)

3 Dec 2026 · Status: **Phase 1 built** (see below); phases 2–5 are backlog ·
Depends on: [claims-and-sources.md](claims-and-sources.md), [place-model.md](place-model.md) ·
Sections from: [utilities.md](utilities.md), [connectivity.md](connectivity.md), [hazards.md](hazards.md),
[safety.md](safety.md), [schools.md](schools.md), [representatives.md](representatives.md), [authorities.md](authorities.md)

## What phase 1 built

| Part | Where | What it does |
| --- | --- | --- |
| Feature | `apps/site/server/features/street.ts` | `geocode()` with the Census Geocoder (`services.census_geocoder`): match, point, state, county, place (incorporated or CDP), county subdivision, tract, congressional, state upper and lower, and school districts. `ourPlaces()` matches our state and city pages by name. `askAll()` asks every entry of `PROVIDERS` about the point in parallel, 6 s each; a failure becomes `status: "error"` with a note. The guide's `home` and `safety` sections for the nearest place we have come along. Links: FCC map for the point, Census Reporter for the tract. |
| Providers | `PROVIDERS` in `street.ts` | FEMA flood zone through `arcgisAt()` on the NFHL (`services.fema_nfhl`), with plain words per zone (`FLOOD`); `electricity`, `gas` and `water` (built 4 Dec 2026, see [utilities.md](utilities.md)); `police` with `DATA_GOV_API_KEY`. Each answer is `ok`, `none` or `error`. A provider's `note` explains a found or empty answer and how old its map is (`NOTES`: `note` in English for API clients, `noteKey` for the site's dictionaries); an error's `note` says which service didn't answer. |
| Route | `POST /api/v1/public/street` in `apps/site/server/routes/reference.ts` | `{address}` in the body only, 5–200 characters, `Cache-Control: no-store`. |
| Page | `/places/street`, `apps/site/web/src/routes/StreetLookup.tsx` | the box and the answer. |
| Tests | `apps/site/tests/street.test.ts` | answer and links, never cached; unmatched address; a provider that fails while the rest answer; overlapping electric territories; a utility listed twice; the private-well message; EPA-estimated and unrecorded water boundaries; every note in the site's English dictionary (stand-ins in `tests/fake-foursquare.ts`, three points: Vero Beach, rural Fellsmere, "Estimated Way"). |

**Built since:** the providers `electricity`, `gas` and `water` (phase 2 rows below, marked built) and `police`
(phase 3), with settings `services.hifld_electric`, `services.hifld_gas`, `services.epa_water`, `services.fbi_cde` and
the key `DATA_GOV_API_KEY`.

The phases below add the rest of what the founder asked for at street level: trash, power, gas, water, internet,
cable and mobile, safety, flood and hazards, schools and representatives, all sourced, with nothing kept.

## Problem

People moving, renting or buying ask the same questions about one address: who picks up the trash, who supplies power,
gas and water, which internet and mobile providers serve it and what the options are, is it safe, is it in a flood
zone, which schools, who represents it. The answers exist in a dozen public datasets, each with its own map. Phase 1
answers flood, districts by name and whatever the city's guide already holds; most of the rest is still a link or missing.

## Users and jobs

| User | Job |
| --- | --- |
| Renter or buyer | "Before I sign: flood zone, internet, schools, trash day." |
| New resident | "I just moved in: who do I call to start power, water and trash?" |
| Remote worker | "Will I have real internet and mobile signal here?" |
| Developer (API) | "Resolve an address to districts and providers without storing it." |

## Scope

**In:** every US street address, a dropped pin and "use my location"; the sections below; one contacts list; a print
view; links to the county, city and neighbourhood pages above the point. US deep; outside the US, a pointer to the
country or city page.

**Not in:** parcels, owners, sale prices, crime incidents at an address, school scores we compute, paid APIs, saving
or sharing a lookup on our servers.

## What others do

| Product | What | Gap |
| --- | --- | --- |
| Zillow, Realtor.com, Redfin | flood, schools, some broadband | the address is kept and tied to leads; scores from private vendors |
| FCC National Broadband Map | providers at a location | broadband only |
| FEMA Flood Map Service Center | flood zone | flood only, hard to read |
| Census Geocoder | districts | raw names, no members, providers or contacts |
| Utility-finder sites | "who is my provider" | lead generation, often wrong for municipal and co-op areas |

More in the [competitor research](../research/competitors.md).

## Requirements

Built in phase 1: L2 (geocode), L3 in part (state, county, place, subdivision, tract), L13 (body only), part of L12
(no-store), L15 (independent providers), flood in L6.

| ID | Requirement | Acceptance |
| --- | --- | --- |
| L1 | Three ways in | An address box (built), "Use my location" (asked only on press) and a map pin. Pin and location post `{lat, lng}` and use the Census Geocoder's `geographies/coordinates` endpoint for the same geographies. |
| L2 | Geocode (built) | No match: show the closest candidates when the geocoder offers any, else the current message. |
| L3 | Where you are | Add the county page (needs [place-model.md](place-model.md) M1), the neighbourhood (Who's On First or our neighbourhood outlines, where loaded), ZIP (ZCTA layer) and "unincorporated <county>" when `place.incorporated` is false. `ourPlaces()` matches by GEOID through `place_ids` (`scheme = 'geoid'`) instead of by name, so two towns of one name in a state can't be confused. |
| L4 | Home and utilities | Electric, gas, water, sewer and trash: provider, ownership, phone and start link, how sure we are. New `PROVIDERS` entries from [utilities.md](utilities.md); trash and sewer from the guide's `home` section (built) until layers exist. |
| L5 | Internet, cable and mobile | Fixed providers reported in the census block with technology and top advertised speeds, and mobile carriers with 4G/5G outdoor coverage at the point; keep the FCC link for the exact location. From [connectivity.md](connectivity.md). |
| L6 | Hazards | Flood (built) plus: the tract's National Risk Index ratings, wildfire risk, storm surge and evacuation zone where published. From [hazards.md](hazards.md). |
| L7 | Safety | Which police agency and fire service cover the point (city police or sheriff for unincorporated areas), non-emergency numbers, and the agency's reported crime rates with the year. No incident maps, no score. From [safety.md](safety.md). |
| L8 | Schools | The districts (built, by name) linked to district pages; the nearest public schools by level with NCES ids and the state report card link; assigned schools only where the district publishes zones we may use. From [schools.md](schools.md). |
| L9 | Representatives | Members for the congressional and state districts (built, as names only), both US senators, county commission and city council districts where researched, with contact links. From [representatives.md](representatives.md). |
| L10 | Who to call | One deduplicated list of every contact on the answer. |
| L11 | Every line sourced | Each answer item carries `source` (built per provider) plus `licence`, `mode`, `as_of`; layer answers name their release. |
| L12 | Nothing kept, proven | The address and point are never written to Postgres, R2, caches, analytics, `api_requests`, `security_events` or logs. A test proves it (below). |
| L13 | No address in URLs (built) | Also for pin and location. |
| L14 | Least exposure | Read our stored facts by GEOID where we have them; live providers get only the point, never the address or a member id. No cache keyed by point (the research suggests an in-memory cache by rounded point; we decline it to keep "nothing kept" literal). If the Census Geocoder allows CORS from our origin, geocode in the browser and post only the point. |
| L15 | Partial answers (built) | Keep per-provider timeouts; add retry of one section from the page (`POST /api/v1/public/street/section/:id` with the point). |
| L16 | Print and save | Print stylesheet; nothing generated on the server. |
| L17 | Rate limits | 20 lookups per 10 minutes and 200 a day per network address (`server/features/security.ts` `RULES`, keyed by a salted hash); 429 with `Retry-After`. |
| L18 | API and MCP | `POST /api/external/v1/street` with a key (open tier, 600 an hour), same rules, counted without the body; MCP tool `lookup_street`. |
| L19 | Outside the US | A non-US point says "Street lookup covers the United States today" and links to the place page that covers it. |
| L20 | Accessible | Keyboard and screen reader; results announced section by section; usable at 320 px. |
| L21 | Entry points | The address box appears on US state, county and city pages and in their guides, scoped to that place (`AddressBox`). |

## How providers grow

`PROVIDERS` stays the one registry. Each entry gains fields so the page and the API can show provenance and so stored
layers and live services look the same:

```ts
type Provider = { id; label; group: "Home" | "Internet" | "Hazards" | "Safety" | "Schools" | "Representatives";
  source: { id; name; url; licence; mode: "store" | "live" };
  covers?: { cc: "US"; states?: string[] };            // asked only where it has data
  needs?: ("point" | "geoids")[];                       // geoids: block, tract, county, districts from the geocoder
  ask: (p: Point, g: Geo) => Promise<Item[] | null> };
```

| Phase | Provider id | Source | How it's asked | PRD |
| --- | --- | --- | --- | --- |
| 1 | `flood` | FEMA NFHL layer 28 | live ArcGIS point query | built |
| 2 (built) | `electricity` | Electric Retail Service Territories, frozen HIFLD copy on NASA NCCS (layer 26) | live `arcgisAt()`, labelled "2025 snapshot"; checked against stored EIA-861 county list | [utilities.md](utilities.md) |
| 2 (built) | `gas` | Natural gas LDC territories, NCCS layer 29 | live `arcgisAt()`, "2025 snapshot" | [utilities.md](utilities.md) |
| 2 (built) | `water` | EPA Water System Service Area Boundaries v3.0 | live `arcgisAt()`; says when the boundary is modelled | [utilities.md](utilities.md) |
| 2 | `schools` | NCES EDGE `School_Districts_Current` and public school locations | live point and envelope queries | [schools.md](schools.md) |
| 2 | `fixed_internet`, `mobile` | FCC BDC bulk, aggregated by us | stored aggregate read by block or tract GEOID (no FCC call per lookup) | [connectivity.md](connectivity.md) |
| 3 | `risk` | FEMA National Risk Index | stored, by tract GEOID | [hazards.md](hazards.md) |
| 3 | `air` | AirNow | live, key | [hazards.md](hazards.md) |
| 3 | `police`, `fire` | FBI agency lists + authorities archive | stored; place name to city agency, else county sheriff | [safety.md](safety.md) |
| 3 | `representatives` | congress-legislators (CC0), Open States | stored by district ids from the geocoder | [representatives.md](representatives.md) |
| 3 | `walkability`, `transit` | EPA National Walkability Index; Mobility Database feeds | stored by block group and place | [transit.md](transit.md) |
| 3 | `people` | Census ACS 5-year | stored by tract | [demographics.md](demographics.md) |
| 4 | `trash`, `sewer` | archive per Incorporated Place GEOID; city route polygons where open | stored record; live route query where published | [utilities.md](utilities.md) |

This follows the design in [the US address data research](../research/us-address-data.md) ("Recommended design"):
live point-in-polygon queries for layers others maintain, our own stored facts read by the geocoder's GEOIDs for the
rest. None of its sample queries was run live; each provider's first commit records one real response as its test
fixture. Any source found to be link-only becomes an entry in `links`, never a provider.

## Data sources

| Source | Used for | Licence | Mode |
| --- | --- | --- | --- |
| US Census Geocoder (`services.census_geocoder`) | address to point and census geographies | US federal, public domain | live (built) |
| FEMA NFHL (`services.fema_nfhl`) | flood zone | federal work | live (built) |
| NASA NCCS mirror of HIFLD electric and gas territories | electric and gas providers | federal work, frozen 2025 snapshot | live |
| EPA Water System Service Area Boundaries v3.0 | water system | federal work | live |
| NCES EDGE | school district and schools | public domain | live |
| FCC BDC (bulk, aggregated by us) | internet and mobile | FCC terms to read; Fabric excluded | stored aggregate |
| FEMA NRI, EPA Walkability, Census ACS | risk, walkability, people | public domain / CC0 | stored by GEOID |
| congress-legislators, Open States | representatives | CC0 / public domain dedication | stored |
| FBI CDE + authorities archive | police, fire, trash, sewer, contacts | public domain; CC0 cited | stored |
| AirNow | air quality now | AirNow guidelines | live |

Endpoints and fields: [US address data research](../research/us-address-data.md).

## Data model

Nothing per lookup. Providers read R2 layers through `server/features/layers.ts`
([claims-and-sources.md](claims-and-sources.md)), `places`, `place_ids` and `claims` for names and links, and the open
data release.

## API

| Route | Status | Body | Answer |
| --- | --- | --- | --- |
| `POST /api/v1/public/street` | built | `{address}`; add `{lat, lng}` | `{address, point, where, districts, pages, services, safety, answers, links}`; add `contacts`, `outside_us` |
| `POST /api/v1/public/street/section/:id` | new | `{lat, lng, geoids}` | one provider's answer |
| `POST /api/external/v1/street` | new | as above | the same, with a key |

## Code changes by phase

| Phase | Files |
| --- | --- |
| 2: home, schools and internet | `server/features/street.ts` (Provider fields, `needs`, `covers`, 4 s timeout as the research advises; providers `electricity`, `gas`, `water`, `schools`, `fixed_internet`, `mobile`); settings `services.hifld_electric`, `services.hifld_gas`, `services.epa_water`, `services.nces_districts` in `server/config.ts`; `server/features/layers.ts` (new, for stored aggregates); `server/features/utilities.ts`, `server/features/connectivity.ts` (new, each exports its providers); `ops/jobs/us/*.py` load jobs; `web/src/routes/StreetLookup.tsx` (groups, provenance line, contacts); `web/src/components/Provenance.tsx` (new) |
| 2: nothing-kept and limits | `server/features/security.ts` (`street` rule); `server/app.ts` (skip analytics for `/api/v1/public/street*`); `server/errors.ts` (never echo the body); `tests/street.test.ts` (nothing-kept test) |
| 3: hazards, safety, schools, representatives | `server/features/hazards.ts`, `placesafety.ts`, `schools.ts`, `representatives.ts` (new, each exports providers); `street.ts` registers them |
| 3: neighbourhood and county | `street.ts` `ourPlaces()` by GEOID and point-in-outline for neighbourhoods (`place_shapes`); breadcrumbs in `StreetLookup.tsx` |
| 4: pin, location, entry points | `web/src/components/place/AddressBox.tsx` (new), used by `Place.tsx` and `PlaceGuide.tsx`; a map pin with `PlaceMap.tsx`; `web/src/lib/geocode.ts` (browser geocoding if CORS allows) |
| 5: API and MCP | an operation in `server/features/extapi-spec.ts`, then `mise run sdk` |

## Web

| Part | File |
| --- | --- |
| Page `/places/street` (built) | `web/src/routes/StreetLookup.tsx`: add groups in a fixed order (Where, Home, Internet, Hazards, Safety, Schools, Representatives, Who to call), a `Provenance` line per item, "couldn't check right now" per failed provider with a retry, a print stylesheet |
| Address box on place pages and guides | `web/src/components/place/AddressBox.tsx` (new), `autocomplete="street-address"` only on the lookup page |
| Pin and location | `web/src/components/PlaceMap.tsx` (pin mode), a "Use my location" button asking only on press |
| Shared section components | `web/src/components/place/*` from [place-pages.md](place-pages.md), given a `point` answer |

## Privacy and abuse

- **We must not become a record of who looked up which home:** L12–L14; no server cache keyed by point; Vercel logs
  carry the path only. The page says: "We don't keep the address you type, or where it is. It's sent to the US Census
  Bureau to find it on the map, and only the point goes to the other public services named below."
- **Scraping:** L17, the API needs a key past the browser limit, Vercel firewall on bursts.
- **Stalking:** nothing about people: no owners, residents or members.
- **Wrong answers:** each section says how sure it is and links to the official lookup; flood says "for insurance,
  use FEMA's official map".
- `/privacy` and the data flows in `web/src/lib/dataflows.ts` list the lookup and every provider.

## Costs

Census Geocoder, FEMA and the other live services are free with no key; R2 layer reads have no egress fee. About 1–2 s
of function time a lookup: under $5 a month at 10,000 lookups. Cost mode `minimal` turns the lookup off with a plain message.

## Plan

1. ~~Phase 1: geocode, our pages, guide sections, flood, FCC link.~~ Built.
2. Electric, gas, water and schools (live), internet (stored aggregates); nothing-kept test; rate limit; provenance.
3. Hazards, safety agencies, schools, representatives; county and neighbourhood.
4. Pin, location, address box on place pages and guides; print.
5. Open API and MCP.

## Acceptance tests

**Unit** (`apps/site/tests/street.test.ts`, stand-ins for the geocoder, FEMA and fixture layers)
- Built: answer and links, no-store; unmatched address; one failing provider.
- A Vero Beach address resolves to Florida, Indian River County, Vero Beach and its tract; `answers` has electric,
  water, fixed internet and flood, each with `source.licence`.
- An address in unincorporated Indian River County says "unincorporated" and lists the sheriff, not a city police.
- A San Francisco address returns the city and county once.
- **Nothing kept:** 50 lookups, then no new rows in any table, no R2 writes (spy), no console output containing the
  address or coordinates, `api_requests` and `ui_daily` unchanged.
- Over 20 lookups in 10 minutes answers 429 with `Retry-After`.
- A Barcelona point answers `outside_us` with Barcelona's page.

**Browser** (`apps/site/e2e/street.spec.ts`)
- Type a Vero Beach address on `/places/street`: each group fills in, each item has a source line, the URL has no
  query string, print hides navigation, keyboard reaches every section, axe passes.
- "Use my location" asks for permission only after the press (mocked).

## Open questions

- [ ] Does the Census Geocoder allow CORS from our origin? If yes, browser geocoding becomes the default (L14).
- [ ] Autocomplete: none in v1 (privacy first), or later from OpenAddresses for seed states?
- [ ] Let a member save a lookup as one of their private places, clearly marked as kept? Proposed: later.
- [ ] Spain: CartoCiudad (IGN) geocodes Spanish addresses; see [spain-catalonia.md](spain-catalonia.md).
