<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Internet, cable and mobile (who serves it, and the options)

3 Dec 2026 · Status: **Backlog** (the street lookup links to the FCC map for the point; World Bank broadband and mobile
figures exist for countries; the US criterion `broadband_coverage` exists for states) · Feeds:
[street-lookup.md](street-lookup.md), [place-pages.md](place-pages.md), [place-guide.md](place-guide.md)

## Problem

Research ([US address data](../research/us-address-data.md) section 5): the FCC has **no free point or address API**;
its Public Data API serves the bulk files and needs an FCC username and API token; the Fabric is licensed through
CostQuest; mobile coverage is published as H3 resolution-9 polygons per provider; providers file twice a year (June 30
and December 31 data).

"Can I work from here?" is a top question for movers and remote workers. The FCC publishes who reports service at
every US location, but the map is one address at a time, and the location points themselves (the Fabric) are licensed,
not public. We need provider choice and speeds for a point, a neighbourhood, a city and a county, from what is public.

## Users and jobs

- **Remote worker:** "Is there fibre or cable here, and how many choices?"
- **Buyer:** "Is this house stuck on satellite or fixed wireless?"
- **Traveller:** "Which carrier has 5G in this town?"
- **Researcher:** "Share of homes in Indian River County with a 1 Gbps option."

## Scope

**In:** fixed providers by technology (fibre, cable, DSL, licensed and unlicensed fixed wireless, satellite) and top
advertised speeds; mobile carriers' 4G/5G coverage; counts of choices; area summaries; national figures for every
country (World Bank, ITU where open). Spain seed: national and Catalan figures (CNMC, open data where licensed).

**Not in:** prices and plans (link to providers), speed tests we run, Fabric location points, signing up.

## What others do

- **FCC National Broadband Map:** authoritative, single address, no area view for the public beyond hexagons.
- **BroadbandNow, HighSpeedInternet.com:** area views, commercial, affiliate-driven.
- **Ookla, Opensignal:** measured speeds, licensed data.

More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| I1 | Fixed at a point | Provider `fixed_internet` in `PROVIDERS` (`server/features/street.ts`) reads our own stored aggregate (no FCC call per lookup) for the address's census block, or the tract if the FCC terms only allow tract-level republishing, and returns each provider and technology that reports service at one or more locations in the block, with the top advertised download and upload, labelled "reported in your block; check the FCC map for your exact address" with the existing FCC link. |
| I2 | Mobile at a point | Provider `mobile` returns carriers whose reported outdoor coverage (4G LTE and 5G, by the FCC's speed classes) contains the point. |
| I3 | Choices summary | "3 wired choices (fibre, cable, DSL), best 1 Gbps" in one line at the top of the section. |
| I4 | Area summaries | County, city and neighbourhood pages show the share of blocks (weighted by housing units from the Census) with: any wired service, 100/20 Mbps or better, 1 Gbps or better, fibre; and providers ranked by blocks served. Stored as claims (`broadband_share_100_20`, `fiber_share`, `providers_fixed`). |
| I5 | Countries | Country pages keep World Bank fixed broadband and mobile subscriptions (built) and add the ITU share of individuals using the internet where open. |
| I6 | Release | Each answer names the FCC data release (for example "June 2026 data"); refresh twice a year when the FCC publishes. |
| I7 | No Fabric | Neither location ids nor coordinates from the licensed Fabric are stored; only aggregates by block and H3 cell. |
| I8 | Cable TV | Where the provider's technology is cable, say so ("cable: TV and internet"); no separate TV dataset. |

## Data sources

| Source | What | Licence | Mode |
| --- | --- | --- | --- |
| FCC Broadband Data Collection, fixed availability (bulk files through the Public Data API; `FCC_BDC_USERNAME`, `FCC_BDC_API_TOKEN`) | provider, technology, speeds, block GEOID, H3-8 cell | FCC API terms (not yet read); the Fabric is licensed and excluded | store aggregates only, after reading the terms |
| FCC BDC mobile coverage (H3-9 polygons per provider and technology) | 4G LTE and 5G-NR outdoor coverage | as above | store (by H3-9 cell) |
| Census (housing units by block) | weighting | public domain | store |
| World Bank (built), ITU (individuals using the internet) | national figures | CC BY 4.0 / check ITU terms | store |
| CNMC (Spain) | broadband coverage | open data terms to confirm | store if allowed |

## Data model

- Layer `fcc-fixed-blocks`: Parquet per state, one row per `(block_geoid, provider_id, technology)` with `max_down`,
  `max_up`, `locations_served` (count, not ids), release. Built by `ops/jobs/us/fcc_bdc.py` from the public CSVs.
- Layer `fcc-mobile`: GeoParquet per carrier and technology, simplified.
- `isps` (new, shared): `provider_id` (FCC), `name`, `holding_company`, `website`, `support_phone` when sourced.
- Claims on places for I4, with `qualifiers.release`.

## Code

| Change | File |
| --- | --- |
| Load jobs | `ops/jobs/us/fcc_bdc.py`, `ops/jobs/us/fcc_mobile.py` (new) |
| Feature | `server/features/connectivity.ts` (new): providers `fixed_internet`, `mobile`; `forPlace()` |
| Registry | `server/features/street.ts`: import and add to `PROVIDERS` |
| Web | `web/src/components/place/Connectivity.tsx` (new) in `Place.tsx`, `StreetLookup.tsx`, `PlaceGuide.tsx` (Home and utilities › internet) |

## API

- `POST /api/v1/public/street` (answers `fixed_internet`, `mobile`)
- `GET /api/v1/public/place/:slug/section/connectivity`
- Open API: `getPlaceConnectivity`.

## Web

A table per technology (provider, down/up), carriers with 4G/5G badges, a choices line, the FCC link, the release.
City pages: a share bar and a choropleth of blocks by best technology (`ChoroplethMap`).

## Privacy and abuse

The block is the smallest unit we show; no location points. Nothing per lookup is kept.

## Costs

The national fixed file is large (tens of GB of CSV); aggregated to block × provider × technology as Parquet it is a few
GB in R2. Load twice a year off Vercel (laptop or ops runner).

## Plan

1. Florida and California blocks; `fixed_internet` provider; Vero Beach and San Francisco (I1, I3, I6, I7).
2. Mobile coverage (I2); area summaries (I4).
3. All states; countries (I5); Spain.

## Acceptance tests

**Unit** (`tests/connectivity.test.ts`)
- A fixture block with fibre and cable returns two providers sorted by speed and the choices line "2 wired choices".
- A block with only satellite says "no wired service reported".
- No field named like a Fabric location id appears in any answer (schema check).
- Area summary weights by housing units, not block count.

**Browser**
- Lookup a Vero Beach address: Internet shows providers, speeds, the release and the FCC link.

## Open questions

- [ ] Read the FCC Public Data API Swagger file and API terms; they decide block versus tract (I1).
- [ ] Do we show the FCC's "served / underserved" classes? Proposed: yes, with the FCC's definitions linked.
