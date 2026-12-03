<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Flood and natural hazards

3 Dec 2026 · Status: **Partial**: the street lookup answers the FEMA flood zone at a point (provider `flood` in
`server/features/street.ts`); US states carry the researched `nri_risk_score` and `nri_top_hazards`; country pages
list the Factbook's environmental issues. County, city and neighbourhood hazard sections are backlog. · Feeds:
[street-lookup.md](street-lookup.md), [place-pages.md](place-pages.md)

## Problem

Flood, hurricane, wildfire, earthquake and heat decide where people can afford to live and insure. Vero Beach sits on a
barrier island and the Indian River Lagoon; San Francisco on active faults. The data is public and good, but split across
FEMA, NOAA, USGS and the Forest Service, each with its own map.

## Users and jobs

- **Buyer:** "Is this house in a flood zone, and will I need flood insurance?"
- **Mover:** "Which hazards matter most in this county, compared with home?"
- **Resident:** "What's my evacuation zone?"

## Scope

**In:** at a point: flood zone (built), storm surge, evacuation zone where published, wildfire risk, the tract's
National Risk Index; at county and city: NRI ratings and expected annual loss, flood zone share, declared disasters
history; at state: researched NRI (built) plus disaster history; countries: Factbook natural hazards (frozen edition).
Spain: flood zones from the national flood mapping system where licensed.

**Not in:** insurance quotes, our own risk scores, climate projections beyond published official layers.

## What others do

- **First Street (Risk Factor on realtor sites):** property scores from a private model; licensed.
- **FEMA NRI site:** good county and tract view, not merged with flood maps.
- **Our position:** official layers only, explained in plain words, sourced.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| H1 | Flood zone (built) | Keep; no polygon means "not mapped here", never "no flood risk" (research); add the zone's insurance meaning ("lenders require flood insurance for federally backed mortgages in A and V zones") from FEMA's own page, and "no digital flood map here" when the NFHL has no panel. |
| H2 | Risk at a point | Provider `risk`: the tract's NRI overall rating and the three highest hazards by expected annual loss, with NRI's own words (Very Low … Very High). |
| H3 | Storm surge | Provider `surge`: NOAA NHC storm surge hazard category at the point for hurricane-prone coasts. |
| H4 | Evacuation zone | Where the state or county publishes zones openly (Florida counties do through the state), provider `evacuation`; else a link to the county's lookup from the archive (`emergency_management`). |
| H5 | Wildfire | From NRI `WFIR_*` for the tract (the USFS image services don't list Identify, so a live point read is unverified); later a bulk job samples the USFS 2024 raster per tract and stores the mean and a high percentile. |
| H6 | Earthquake | For places in USGS high-hazard areas, the USGS hazard level and a link to the Unified Hazard Tool. |
| H7 | Area sections | County and city pages: NRI ratings for every hazard with expected annual loss, the share of area and of housing in FEMA's 1% flood zone (area summary), and FEMA disaster declarations by year (last 20 years). |
| H8 | Plain words | Each hazard says what it means for a resident in one sentence; no colour without text. |
| H9 | No ranking of "worst" | Rankings may weigh risk (existing profiles) but pages never say "most dangerous place". |
| H10 | Air quality now | Provider `air` (live, `AIRNOW_API_KEY`): current AQI near the point, "Data: AirNow", preliminary data said plainly; never stored. Whether an in-memory hourly cache by a ~1 km rounded point is acceptable is an open question below. |

## Data sources

| Source | What | Licence | Mode |
| --- | --- | --- | --- |
| FEMA NFHL | flood zones | public domain | live (built) |
| FEMA National Risk Index (county and tract; `TRACTFIPS`, `RISK_RATNG`, `EAL_SCORE`, `{ERQK,WFIR,CFLD,RFLD,HRCN,TRND,HWAV,WNTW}_RISKR`…) | 18 hazards, ratings, expected annual loss | federal work | store, joined by the geocoder's tract GEOID |
| AirNow | current air quality | AirNow Data Use Guidelines (to read) | live |
| FEMA disaster declarations (OpenFEMA) | declarations by county | public domain | store |
| NOAA NHC storm surge hazard maps | surge categories | public domain | store or live |
| USFS Wildfire Risk to Communities | community wildfire risk | public domain | store |
| USGS seismic hazard | hazard levels | public domain | link or store |
| State evacuation zones (Florida) | zones | state open data, confirm | store if allowed, else link |
| World Factbook (frozen) | national natural hazards | public domain | store (built) |

Endpoints and fields: [US address data research](../research/us-address-data.md) section 7.

## Data model

- Layers: `fema-nri-tracts` (attributes only, joined by GEOID), `noaa-surge`, `usfs-wildfire`, `fl-evacuation`.
- Claims: `nri_rating`, `nri_eal`, `nri_hazards` (per county and city), `flood_zone_share`, `disaster_declarations`.
- FEMA flood shares for places are computed by `ops/jobs/us/nfhl_share.py` from the NFHL state downloads.

## Code

| Change | File |
| --- | --- |
| Feature | `server/features/hazards.ts` (new): move `FLOOD` and the `flood` provider from `street.ts`; add `risk`, `surge`, `evacuation`, `wildfire`; `forPlace()` |
| Registry | `street.ts` imports the hazard providers |
| Jobs | `ops/jobs/us/fema_nri.py`, `openfema.py`, `nfhl_share.py`, `noaa_surge.py`, `usfs_wildfire.py` |
| Web | `web/src/components/place/Hazards.tsx`; `StreetLookup.tsx` uses it for the Hazards group |

## API

`POST /api/v1/public/street` (Hazards group), `GET /api/v1/public/place/:slug/section/hazards`, open API `getPlaceHazards`.

## Web

A list of hazards with rating badges and a sentence each; flood zone with the FEMA link; a small bar chart of expected
annual loss by hazard with a table alternative; declarations as a year strip.

## Privacy and abuse

Points are not kept. No hazard data is tied to a person.

## Costs

NRI and declarations are small; surge and wildfire layers a few GB in R2. Flood shares are a one-off heavy job per year.

## Plan

1. Move flood into `hazards.ts`; NRI at tract and county (H2, H7 partial).
2. Surge, evacuation for Florida, wildfire for California (H3–H5).
3. Flood shares and declarations nationwide (H7); earthquake (H6).

## Acceptance tests

**Unit** (`tests/hazards.test.ts`; `tests/street.test.ts` keeps the built flood cases)
- A fixture tract returns its top three hazards ordered by expected annual loss.
- Zone `X` says moderate to low risk and no insurance requirement sentence; `AE` says high risk with the requirement.
- A point outside any surge polygon returns `none`, not `error`.

**Browser**
- Vero Beach page shows Hazards with hurricane and flood; lookup a beachfront address and see flood zone, surge and the evacuation zone or its link.

## Open questions

- [ ] Florida evacuation zones: confirm the state layer's licence.
- [ ] AirNow: no cache at all (strict reading of "nothing kept"), or an in-memory hourly cache keyed by a ~1 km rounded point as the research suggests? Proposed: no cache; AirNow's hourly limits are generous for our volume.
- [ ] Should sea level rise scenarios (NOAA) appear, or only current hazards? Proposed: a link only.
