<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Utilities (power, gas, water, sewer and trash)

4 Dec 2026 · Status: **Phase 1 built: live answers** (the street lookup asks the `electricity`, `gas` and `water` providers in `street.ts` for every US point, and each answer says how we know it: U1 overlaps, U4, U5, U11; EIA-861 prices, trash and sewer, CCAs and area shares are next) · Depends on: [claims-and-sources.md](claims-and-sources.md) · Feeds:
[street-lookup.md](street-lookup.md), [place-guide.md](place-guide.md), [place-pages.md](place-pages.md)

## Problem

"Who supplies power here?" has no single answer at city level. A US city can be split between an investor-owned
utility and a co-op; a county can have a municipal water system in town and private wells outside; trash can be city
crews in one neighbourhood and a franchise hauler across the street. People need the answer for their address, and a
fair summary for a city or county.

## Users and jobs

- **New resident:** "Who do I call to start power, gas, water and trash, and what does it cost roughly?"
- **Buyer:** "Is this house on city water and sewer, or well and septic?"
- **Researcher:** "Which utility serves most of Indian River County?"

## Scope

**In:** for every US point, county and city: electric delivery utility (and retail choice where it exists), natural
gas distribution utility (or "no piped gas mapped"), community water system, sewer (where known), trash and recycling
collector; contacts; average residential electric price by utility; drinking water violations (link and counts).
Spain seed: who supplies water and collects waste in Barcelona (public operators), electricity distributor by area.

**Not in:** live outage maps (link only), bills, signing up on someone's behalf, comparison-shopping retail electricity
plans (link to the state's official comparison site), propane dealers.

## What others do

- **Utility-finder sites:** lead generation; often wrong for municipal and co-op areas.
- **Realtor sites:** sometimes name the utility, without a source.
- **EIA, EPA tools:** correct but one utility type each, built for analysts.

More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| U1 | Electric at a point | The street lookup names the electric utility whose retail service territory contains the point, with its ownership (investor-owned, co-op, municipal, political subdivision, federal), phone and start-service link. Where territories overlap, list each with "check with both". |
| U2 | Supply versus delivery | Where a community choice aggregator or retail choice applies (for example a California CCA), show both roles: who delivers and who supplies by default, with how to opt out, from sourced records. |
| U3 | Electric price | The utility's average residential price per kWh from EIA-861 (revenue ÷ sales, residential class), with the year. |
| U4 | Gas | The natural gas distribution utility whose territory contains the point; when none, say "No piped gas utility mapped here; homes often use propane or electric" only if the layer covers the state. |
| U5 | Water | The community water system whose service area contains the point (name, PWSID, population served, owner type, and whether the boundary is from the state or modelled by EPA), its phone and website when sourced, health-based violations in the last 5 years (count and link to EPA ECHO). Outside any service area: "Likely a private well; check with the county health department" linking the county's authority card. |
| U6 | Sewer | Sewer provider from the authorities archive (`sewer` topic) for the city or district; where unknown, say so. Never infer from water. |
| U7 | Trash | Collector from the archive (`trash` topic), keyed by the Incorporated Place GEOID, else the county subdivision or county: city crews, county, or franchise hauler (`kind: provider`), with the collection-day lookup link and bulky-item and drop-off links. Where a city publishes route or day polygons under an open licence, the record names the dataset and the lookup asks it live for the pickup day; otherwise "Find your day" links the hauler's tool. Seeds from the research: San Francisco (Recology, calendar tool only), Vero Beach city limits (the city's Solid Waste Division; no online schedule), unincorporated Indian River County (WM franchise; found in search only, to be read and sourced). |
| U8 | City and county summary | Place pages show each utility type with the share of area and of population each provider serves (area summaries, [claims-and-sources.md](claims-and-sources.md) S4), e.g. "Water: City of X (78% of residents); private wells (rest)". |
| U9 | Regulators | Each section names the regulator (state public service commission for investor-owned utilities, the board for co-ops and municipals) with its complaint line, from the archive. |
| U10 | Freshness | Layers refresh yearly (EIA-861 and territories) or when the publisher updates; each answer shows the release year. |
| U11 | Confidence | Each answer says how it was found and how old the map is: "inside the mapped territory (2025 snapshot)", "EPA modelled boundary", "the city's researched provider", "county default". No match for gas means "no gas utility found", never "no gas". |

## Data sources

| Source | What | Licence | Mode |
| --- | --- | --- | --- |
| EIA Form 861 (annual ZIP; final 2025 data out 7 Oct 2026, next due Aug 2027) | `Service_Territory` (utilities by county), `Utility_Data`, sales and revenue (price per kWh) | US federal, public domain | store |
| Electric Retail Service Territories (HIFLD, ORNL). HIFLD Open went offline in August 2025; a frozen copy is served by NASA NCCS (`hifld_open/energy/FeatureServer/26`) | territory polygons with EIA id, type, website, telephone | federal work | live point query, labelled "2025 snapshot"; checked against EIA-861 for the county |
| Natural Gas LDC Service Territories (same mirror, layer 29) | gas territories, residential price | federal work | live, "2025 snapshot" |
| EPA Water System Service Area Boundaries v3.0 (17 Mar 2026; about 44,000 community systems; about 60% from states or utilities, the rest modelled) | water service areas with PWSID, population served, method and verification status | federal work | live point query; per-place PWSIDs stored |
| EPA ECHO Detailed Facility Report | violations | federal work | link (each boundary carries it) |
| NREL utility rates (CC BY, flagged by the competitor research) | average residential rate by utility | CC BY 4.0 | store, credited (confirm the current dataset) |
| State water boundary layers (for example California's drinking water system area boundaries) | better water areas in seed states | state open data terms (check per state) | store when allowed, else link |
| Authorities archive | trash, sewer, municipal contacts, CCAs, regulators | CC0, cited | store |
| Spain: Àrea Metropolitana de Barcelona, Aigües de Barcelona, Open Data BCN | water, waste | CC BY 4.0 (Open Data BCN); facts cited | store |

Endpoints, fields and dates come from [the US address data research](../research/us-address-data.md) (sections 2–4
and 6). None of its sample queries was run live: run each once and record the real field names before coding. A
source that turns out to be `link` cannot be loaded (S8). Watch HIFLD Next and EIA for a maintained territory layer to
replace the frozen mirror.

## Data model

- **At a point: live**, as the research recommends: ArcGIS point-in-polygon queries (`returnGeometry=false`, only the
  fields needed) through `arcgisAt()` in `street.ts`, 4 s each. Nothing kept.
- **Per place: stored**, through the data repository: EIA-861 utilities per county, gas LDC names per county, water
  systems (PWSID, name) per city, trash hauler per city. Area shares (U8) come later from a bulk job that downloads the
  same layers once a year to R2 (`layers/electric-territories/…`) under [claims-and-sources.md](claims-and-sources.md).
- `utilities` (new, shared, server-owned): `id` (`eia:<utility id>`, `pwsid:<id>`, `ia:<authority id>`), `kind`
  (`electric | gas | water | sewer | trash`), `name`, `ownership`, `website`, `phone`, `start_url`, `regulator_id`,
  `source_id`, `as_of`. Contacts come from the archive when it has the utility; otherwise from the federal record.
- Claims on places: `electric_provider_share`, `gas_provider_share`, `water_provider_share`,
  `electric_price_residential` (per utility, on the utility's row via claims keyed `utility:<id>`), `water_violations_5y`.

## Code

| Change | File |
| --- | --- |
| Providers | Built in `server/features/street.ts` (`PROVIDERS`, with a `note` per provider); was planned as `server/features/utilities.ts` (new), exporting `electricity` (NCCS layer 26), `gas` (layer 29), `water` (EPA `Water_System_Boundaries/0`); `street.ts` adds them to `PROVIDERS`; endpoints are settings `services.hifld_electric`, `services.hifld_gas`, `services.epa_water` in `server/config.ts` (then `mise run docs`) |
| Per-place facts | `ops/jobs/us/eia861.py` (new) writes a run for the data repository; `utilities.ts` `forPlace(placeId)` reads the resulting claims |
| Bulk layers for shares | `ops/jobs/us/territories_to_r2.py` (later, phase 3) |
| Archive join | `server/features/authorities.ts`: `byTopic` for `trash`, `sewer` with district layers |
| Web | `web/src/components/place/Utilities.tsx` (new), used by `Place.tsx`, `PlaceGuide.tsx`, `StreetLookup.tsx` |

## API

- `GET /api/v1/public/place/:slug/section/utilities`
- In `POST /api/v1/public/street`: providers `electricity`, `gas`, `water` registered in `PROVIDERS` (`server/features/street.ts`), exported from `utilities.ts`
- Open API: `getPlaceUtilities`, part of `lookup`.

## Web

A card per utility type: provider name, ownership badge, phone, start-service link, price (electric), violations
(water), regulator, `Provenance`, and "how we know" (U11). City pages add a small share bar per type.

## Privacy and abuse

Public records only. No account numbers, no sign-ups through us, no referral links.

## Costs

Territory and water layers together are under 2 GB of GeoParquet; EIA tables are small. Load jobs run yearly on a laptop
or the ops runner.

## Plan

1. Live `electricity`, `gas` and `water` providers nationwide (they are point queries); EIA-861 per county for Florida and California (U1, U3–U5, U11).
   **Built 4 Dec 2026:** the live providers and how each answer reads. A found territory says "Inside the mapped electric
   territory (2025 snapshot of the federal map)"; two territories at one point say "check with each of them"; no gas match
   says "No gas utility found here…", never "no gas"; each water system says whether its boundary came from the system or
   its state or was estimated by EPA (EPA's `Symbology_Field`: `System Sourced` or `Modeled`, read live 4 Dec 2026); no
   water system says the home likely has a private well and the county health department can confirm. Each note names its
   map's age (U11) and is translated on the site (`noteKey`). The gas layer is national, so the propane line shows in
   every state (U4). Not yet: EIA-861 prices (U3); a link from the well message to the county's authority card (U5);
   a per-state coverage flag for that message (EPA's v3.0 covers every state, but how complete each is varies);
   violation counts (the EPA report link is there).
2. Trash and sewer for the seed cities from researched archive entries (U6, U7); city summaries from per-place facts.
3. CCAs (U2); area shares from bulk layers (U8).
4. Trash grows city by city, starting where members have the most places (the research's advice).

## Acceptance tests

**Unit** (`tests/utilities.test.ts`, fixture layers in `tests/fixtures/layers/`)
- A point inside one territory returns that utility; a point in an overlap returns both with the overlap note.
- A point outside every water area returns the well message only when the state's coverage flag is set.
- Price per kWh is revenue / sales for the residential class, rounded to 0.1 cents, with the year.
- Trash for a city with a franchise hauler shows the hauler (kind `provider`) and the city as the contracting authority.

**Browser**
- Lookup a San Francisco address: Electric shows the delivery utility and the default supplier; Water shows the system
  with violations count and an EPA link; each card has a source line.

## Open questions

- [ ] HIFLD Next or a maintained EIA layer: switch when one appears; until then every electric and gas answer says "2025 snapshot".
- [ ] Trash collection days: some cities publish route layers under open licences; load them, or always link?
- [ ] Do we show average bills (EIA) or only price per kWh? Proposed: price only; bills depend on the home.
