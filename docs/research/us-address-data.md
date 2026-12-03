<img src="../assets/banner-research.svg" alt="Research: what we found, and where it came from." width="100%" />

# Who serves this place, and what is it like: free US data by address

Researched in December 2026. This page lists the free public sources that answer "who serves this place and what is
it like" for a US street address or a point. The core is short. The Census Geocoder turns an address into a point and
its census areas (tract, place, districts). From the point, ArcGIS point-in-polygon queries name the electric utility,
the gas company, the water system, the school district and the flood zone. Tract-level files give hazard risk (FEMA
National Risk Index), walkability (EPA) and demographics (Census ACS). These are public domain or CC0, so we can store
them per place. Broadband (FCC) and USPS post offices have no open point API. Trash pickup has no national source. Crime
is by agency, not by point. Some HIFLD layers that many guides point to went offline in August 2025. They live on only as
frozen mirrors.

**How we checked.** Every endpoint below was found with a web search and opened (its documentation page or its ArcGIS
service metadata). Our research sandbox could not send live sample queries (its network proxy blocks these hosts), so
**no sample response was run**. Run each sample URL once before you build on it. Each table has a "Checked" column:

- **docs**: we opened the documentation page or service metadata that shows this URL, parameter or field.
- **not verified**: we could not open a page that shows it. Confirm it before use.

We will **not store address lookups**. We may store **aggregated facts per place** (county, city, tract) in the open
data repository (see [Open place research](../open-data.md)).

## 1. Geocoding: address to point and census areas

**US Census Geocoder.** Free, no key, US plus Puerto Rico and the Island Areas. One call returns the matched address,
the point, and every census area that contains it. The data is a US government work.

| What | Value | Checked |
|---|---|---|
| Address to point and areas | `GET https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress?address={one line}&benchmark=Public_AR_Current&vintage=Current_Current&layers=all&format=json` | docs |
| Address in parts | `.../geocoder/geographies/address?street=&city=&state=&zip=` (minimum `street`+`zip`, or `street`+`city`+`state`) | docs |
| Point to areas (no address) | `.../geocoder/geographies/coordinates?x={lon}&y={lat}&benchmark=Public_AR_Current&vintage=Current_Current&layers=all&format=json` | docs |
| Point only (no areas) | `.../geocoder/locations/onelineaddress?address=&benchmark=Public_AR_Current&format=json` | docs |
| Batch | `.../geocoder/geographies/addressbatch` and `.../coordinatesbatch`, CSV upload, 10,000 rows a file; batch returns only state, county, tract and block | docs |
| `layers` | comma list of layer ids or names, or `all` | docs |
| Auth / limits | none / no rate limit stated | docs |
| CORS | not supported; call it from the server (or JSONP with `callback`) | docs |

**Layers we want** (names as the service lists them; the set depends on the vintage): States, Counties, County
Subdivisions, Incorporated Places, Census Designated Places, Census Tracts, Census Block Groups, Census Blocks,
Congressional Districts, State Legislative Districts - Upper, State Legislative Districts - Lower, Unified School
Districts, Elementary School Districts, Secondary School Districts, 2020 Census ZIP Code Tabulation Areas, Metropolitan
Statistical Areas.

**Fields we use.** From `result.addressMatches[0]`: `matchedAddress`, `coordinates.x` (lon), `coordinates.y` (lat), and
`geographies.{layer}[0]` with `GEOID`, `NAME` and the codes (`STATE`, `COUNTY`, `TRACT`, `BLKGRP`). The per-layer field
names are **not verified**: check one live response.

**Freshness.** `Public_AR_Current` and `Current_Current` follow the latest TIGER release. The docs give no schedule.

Sources: [Geocoding Services API](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html) ·
[layer names](https://census-geocoder.readthedocs.io/en/latest/geographies.html).

## 2. Electricity provider

There are two sources. Neither is maintained by its first publisher any more in the same form.

**A. Electric Retail Service Territories polygons (HIFLD, ORNL).** HIFLD Open (DHS) went offline in August 2025. A
frozen copy is still served by NASA's NCCS mirror. The data is a federal work. No update is expected, so treat it as a
snapshot. HIFLD Next (by Public Environmental Data Partners) is a community re-host. We could not open it.

| What | Value | Checked |
|---|---|---|
| Point query | `GET https://maps.nccs.nasa.gov/mapping/rest/services/hifld_open/energy/FeatureServer/26/query?geometry={lon},{lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=id,name,type,website,telephone,holding_co,customers,year,state&returnGeometry=false&f=json` | layer docs; the query is the standard ArcGIS form |
| Fields | `id` (EIA utility id), `name`, `type` (investor owned, cooperative, municipal, and so on), `website`, `telephone`, `holding_co`, `customers`, `retail_mwh`, `year`, `state`, `source`, `sourcedate` | docs |
| Geometry | polygon; formats JSON, GeoJSON, PBF; up to 100,000 records a query | docs |
| Auth / limits | none / none stated | docs |
| Licence | federal work. Copyright line credits ORNL, LANL, INL, NGA and the HSIP team | docs |
| Freshness | frozen; no date in the metadata (the `sourcedate` field is empty in the metadata) | docs |

A point can fall in more than one territory (overlaps are real: a co-op and an IOU in the same county). Show every match.

**B. EIA-861 Service Territory file (authoritative, by county).** EIA's annual survey lists every county where each
utility delivers power. Final 2025 data came out on October 7, 2026. The next release (early 2026 data) is due in
August 2027. It is a ZIP download, not an API. It answers "which utilities serve this county", not "which serves this
address". It is a federal work, so we can store it.

| What | Value | Checked |
|---|---|---|
| Download | `https://eia.gov/electricity/data/eia861` (annual ZIP, e.g. `f8612025.zip`) | docs |
| Files | `Service_Territory` (utility by state and county), `Utility_Data` (NERC region, ISO/RTO, activities) | docs |

**Recommended.** Show polygon matches live, labelled "may be out of date (2025 snapshot)". Store the EIA-861 county
list per county in the data repository, and use it to check the polygon answer.

Sources: [layer 26 metadata](https://maps.nccs.nasa.gov/mapping/rest/services/hifld_open/energy/FeatureServer/26?f=pjson) ·
[EIA-861](https://eia.gov/electricity/data/eia861) · [HIFLD shutdown](https://www.datarescueproject.org/hifld-data-saved/) ·
[HIFLD Next](https://www.datarescueproject.org/hifld-next/).

## 3. Natural gas

**Natural Gas Local Distribution Company Service Territories (HIFLD, ORNL and Argonne).** Same situation as electricity:
a frozen mirror on NASA NCCS.

| What | Value | Checked |
|---|---|---|
| Point query | `GET https://maps.nccs.nasa.gov/mapping/rest/services/hifld_open/energy/FeatureServer/29/query?geometry={lon},{lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=name,type,website,telephone,holdingco,total_cust,res_price,state&returnGeometry=false&f=json` | layer docs |
| Fields | `svcterid`, `name`, `type`, `website`, `telephone`, `holdingco`, `county`, `countyfips`, `state`, `res_cust`, `total_cust`, `res_price`, `comm_price`, `ldc_state`, `region` | docs |
| Auth / licence | none / federal work (credits ORNL, ANL, NGA HSIP) | docs |
| Freshness | frozen snapshot; `sourcedate` empty in the metadata | docs |

Many homes have no piped gas. No match means "no gas utility found", not "no gas".

Source: [layer 29 metadata](https://maps.nccs.nasa.gov/mapping/rest/services/hifld_open/energy/FeatureServer/29?f=pjson).

## 4. Water

**EPA Water System Service Area Boundaries.** EPA, maintained and current. Version 3.0 came out on March 17, 2026. It
covers over 44,000 community water systems and about 80,000 non-community systems. About 60% of community boundaries
come from states or utilities. EPA modelled the rest with machine learning. Show the method and the verification status.

| What | Value | Checked |
|---|---|---|
| Point query | `GET https://services.arcgis.com/cJ9YHowT8TU7DUyn/ArcGIS/rest/services/Water_System_Boundaries/FeatureServer/0/query?geometry={lon},{lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=false&f=json` | service docs (layer 0 "Final", Query enabled, JSON only, 2,000 records a query) |
| Fields (data dictionary v3) | PWSID, PWS Name, Primacy Agency, PWS Type Code (CWS, NTNCWS, TNCWS), Primary Source Code (GW, SW, GU), Population Served Count, Service Connections Count, Symbology Field (system-sourced or modelled), Model Method, Verification Status, Data Source, Detailed Facility Report (ECHO link) | data dictionary; the exact service field spelling is **not verified** (use `outFields=*` once and read it) |
| Wholesale links | table 2 `Buyer_Seller` | docs |
| Auth / limits | none / none stated | docs |
| Licence | EPA gives a disclaimer, not a licence. A federal work. Bulk ZIP: `PWS_Boundaries_Latest.zip` in the `USEPA/ORD_SAB_Model` GitHub repository | docs |

Filter to `PWS Type Code = CWS` for "who supplies your tap". No match usually means a private well.

**Violations (SDWIS) through Envirofacts.** Free, no key. Base `https://data.epa.gov/dmapservice/`. Pattern
`{program}.{table}/{column}/{operator}/{value}/{first}:{last}/{format}`. The SDWIS table and column names
(`sdwis.violation`, `pwsid`) are **not verified**: check them in the Envirofacts model before use. The simpler path is
the `Detailed Facility Report` link that each boundary already carries (EPA ECHO). Link to it rather than copy it.

Sources: [service](https://services.arcgis.com/cJ9YHowT8TU7DUyn/ArcGIS/rest/services/Water_System_Boundaries/FeatureServer?f=pjson) ·
[data dictionary v3](https://d32i4z0dxazdtp.cloudfront.net/system/files/documents/2026-03/data-dictionary_v3_03162026.pdf) ·
[FAQ](https://www.epa.gov/ground-water-and-drinking-water/community-water-system-service-area-boundaries?tab=faq) ·
[Envirofacts web services](https://epa.gov/enviro/web-services).

## 5. Internet and mobile

**FCC National Broadband Map (Broadband Data Collection).** There is **no free public point or address API**.

- Fixed service is reported per Broadband Serviceable Location (BSL) in the "Fabric". The Fabric (addresses, points,
  building type) is licensed through CostQuest. Non-providers can get a Standard licence (for challenges only) or a
  Research licence (non-commercial broadband research). Neither fits a public product.
- The public can download availability **by Location ID**, with the census block GEOID (15 digits) and the H3
  resolution-8 cell, plus summaries by state, county, congressional district, place and CBSA.
- Mobile coverage (3G, 4G LTE, 5G-NR, outdoor and in-vehicle) is published as H3 resolution-9 polygons per provider
  (Shapefile or GeoPackage).
- Providers file twice a year: data as of June 30 (due September 1) and December 31 (due March 1).

| What | Value | Checked |
|---|---|---|
| Public Data API | FCC lists a "Public Data API Specifications" document and a Swagger file on its Key Reference Documents page. It serves the **bulk download files**, not point queries | docs (title only; we could not open the spec) |
| Auth | every endpoint needs an FCC username (the account email) and an API token: log in at broadbandmap.fcc.gov, click your name, Manage API Access, Generate | docs (via the `bdcdata` client) |
| Exact base URL, paths and header names | **not verified**. Read the Swagger file before coding | not verified |
| Env vars | `FCC_BDC_USERNAME`, `FCC_BDC_API_TOKEN` | our naming |
| Licence | FCC API terms of service (we could not open it). Location-level data mixes in the licensed Fabric | not verified |

**Recommended.** Do not call the FCC per lookup. Run a twice-yearly job: download the fixed summary by census block (or
H3-8) and the mobile H3-9 coverage. Aggregate to tract or county: provider count, best technology, share of locations
with 100/20 Mbps or better, and which carriers have 5G. Store only those aggregates. At lookup time, read our own
aggregate by the tract GEOID from step 1. Link to `broadbandmap.fcc.gov` for the address-level answer. Check the FCC terms
before publishing derived per-place facts.

Sources: [Key Reference Documents](https://help.bdc.fcc.gov/hc/en-us/articles/6789299021723-Key-Reference-Documents) ·
[Fabric access](https://help.bdc.fcc.gov/hc/en-us/articles/10419121200923-How-Entities-Can-Access-the-Location-Fabric) ·
[What's on the map](https://help.bdc.fcc.gov/hc/en-us/articles/13532984820379-What-s-on-the-National-Broadband-Map) ·
[bdcdata (token steps)](https://pypi.org/project/bdcdata/) ·
[data downloads guide](https://data.wprdc.org/dataset/e464669e-4271-4a03-ac31-74c3c1eb583a/resource/6221327f-2dc5-4740-9849-98c9fac7735a/download/broadband-map-data-downloads.pdf).

## 6. Trash and recycling

**There is no national source.** Pickup is a city service, a county district or a private hauler under franchise.
What we found:

| Place | Who | Data | Checked |
|---|---|---|---|
| San Francisco | Recology (city franchise) | Web calendar tool only, `https://www.recology.com/recology-san-francisco/collection-calendar/`; no feed or API | docs |
| Vero Beach, FL (city limits) | City Solid Waste Division, 3405 Airport West Dr, (772) 978-5300, `https://www.covb.org/309/Residential-Services` | No schedule, map or lookup online | docs |
| Unincorporated Indian River County, FL | WM (franchise) | PDF brochure | search result only |
| Boston | City | "Trash Schedules by Address" on data.boston.gov, PDDL (public domain) | docs |
| Many cities | City | Route or day polygons on data.gov ("Sanitation Routes", "Recycling Pickup Days", "Solid Waste and Recycling Collection Routes") | search results only |

**Per-city approach.**

1. Use the Incorporated Place GEOID from step 1. If there is none, use the County Subdivision or county.
2. Research each place once, in the data repository, as a sourced fact: the hauler (`name`, `website`, `phone`), whether
   it is the city or a franchise, the lookup URL, and the bulky-item and drop-off links. These are short, sourced, and
   storable.
3. Where a city publishes route polygons (Socrata, CKAN or ArcGIS), record the dataset URL and its licence. At lookup,
   run a point-in-polygon query for the pickup day and show it live. Do not store the answer for the address.
4. Otherwise show "Find your day" with the hauler's own lookup link.
5. Start with the cities where members have the most places, not with a national crawl.

## 7. Safety and hazards

### Crime (FBI Crime Data Explorer)

Crime is reported by agency (ORI), not by point. A free api.data.gov key is needed.

| What | Value | Checked |
|---|---|---|
| Agencies by state | `GET https://api.usa.gov/crime/fbi/cde/agency/byStateAbbr/{ST}?API_KEY={key}` | docs (an example script) |
| Other endpoints (offense counts by agency and month) | in the Swagger docs at `https://cde.ucr.cjis.gov/LATEST/webapp/#/pages/docApi`. Paths **not verified** | not verified |
| Agency fields | `ori`, `agency_name`, `latitude`, `longitude`, `county_name` (and type) | docs (from a client package's bundled copy) |
| Key | api.data.gov key; `X-Api-Key` header or `api_key`/`API_KEY` parameter. Default limit 1,000 requests an hour. `DEMO_KEY`: 30 an hour and 50 a day per IP | docs |
| Licence | public domain (US government label) | docs |
| Freshness | CDE releases monthly. Data runs to about the 14th of the release month | docs |

**Point to agency.** There is no official point-to-ORI service. Use this order:

1. City police: match the Incorporated Place name and state from step 1 to an agency of type city in the state's
   agency list. Cache the per-state list (it is public domain).
2. Unincorporated areas: the county sheriff (match the county name).
3. Campus, transit and state police overlap; show them only as "also here".

The HIFLD local law enforcement layer has an `ori` field. Its records were last checked between 2004 and 2009, so do
not use it for this match.

**Store per place.** Store yearly offense rates per agency, aggregated, in the data repository. Show them as "reported to
the FBI by {agency}", with its coverage (months reported) and a note that reporting varies.

**City open data.** Many cities (San Francisco among them) publish incident data with points. It is often too detailed
to show beside a home address. Aggregate it to tract or neighbourhood per year, and store only that.

### Flood zone (FEMA National Flood Hazard Layer)

Live, effective FIRM data. Free, no key.

| What | Value | Checked |
|---|---|---|
| Service | `https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer`; layer **28** is Flood Hazard Zones (27 boundaries, 3 FIRM panels, 1 LOMRs) | docs |
| Point query | `GET https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query?geometry={lon},{lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=FLD_ZONE,ZONE_SUBTY,SFHA_TF,STATIC_BFE,DFIRM_ID&returnGeometry=false&f=json` | layer docs; query is the standard ArcGIS form |
| Fields | `fld_zone` (A, AE, VE, X, D and so on), `zone_subty`, `sfha_tf` (T means a Special Flood Hazard Area), `static_bfe`, `dfirm_id` | docs (from the mirror of the same layer) |
| Limits | WFS capped at 1,000 features; the server accepts TLS 1.2 only | docs |
| Licence / freshness | federal work / new data "added continually" | docs |

No polygon means no digital FIRM there. Say "not mapped". Do not say "no flood risk". Show this live. Store only a
per-tract share of area in an SFHA if we compute it in bulk.

### Hazard risk by tract (FEMA National Risk Index)

Storable. A good per-place summary of 18 hazards.

| What | Value | Checked |
|---|---|---|
| Bulk | CSV, shapefile and geodatabase; "All Census Tracts" table, from `https://hazards.fema.gov/nri/data-resources` | docs |
| Services | FEMA's NRI group on ArcGIS Online; a copy at `https://mapservices.pasda.psu.edu/server/rest/services/pasda/FEMA_NationalRiskIndex/MapServer/0` (Penn State) | docs |
| Fields | `TRACTFIPS`, `RISK_SCORE`, `RISK_RATNG`, `EAL_SCORE`, `SOVI_SCORE`, `RESL_SCORE`, `NRI_VER`; per hazard `{PREFIX}_RISKR` (rating), `_RISKS` (score), `_RISKV` (value). Prefixes include `ERQK` earthquake, `WFIR` wildfire, `CFLD` coastal flood, `RFLD` riverine flood, `HRCN` hurricane, `TRND` tornado, `HWAV` heat wave, `WNTW` winter weather | docs |
| Licence | not stated on the page; a federal work | docs |

Join by the tract GEOID from step 1. Store per tract and roll up to county and place.

### Earthquake

Use the NRI `ERQK_*` fields per tract. The USGS Seismic Design web services (`https://earthquake.usgs.gov/ws/designmaps/`,
for example `asce7-22`) give point values for engineers. We could not read their parameters (the page needs a browser).
They are not needed for a place summary. The ASCE Hazard Tool API is paid; skip it.

### Wildfire (Wildfire Risk to Communities, USDA Forest Service)

30 m rasters (2024 version): burn probability, risk to homes, and more. The ArcGIS image services
(`https://apps.fs.usda.gov/fsgisx01/rest/services/RDW_Wildfire/RMRS_WRC_BurnProbability/ImageServer`, and
`RMRS_WRC_HousingUnitRisk`) list Image, Metadata and Catalog. They do not list Identify, so a live point read is **not
verified**. Federal work. **Recommended:** use NRI `WFIR_*` per tract. Add a bulk job later that samples the raster per
tract and stores the mean and the high-percentile value.

### Air quality (AirNow, EPA and partners)

Live only. Needs a free key.

| What | Value | Checked |
|---|---|---|
| Current by point | `GET https://www.airnowapi.org/aq/observation/latLong/current/?format=application/json&latitude={lat}&longitude={lon}&distance=25&API_KEY={key}` | path and parameter names from docs and a client's code; the full URL is **not verified** as a whole |
| Forecast by point | `/aq/forecast/latLong/` (date parameter name not verified) | docs (path only) |
| Key | free, from the AirNow API site login | docs |
| Limits | per service, hourly; on overrun no data until the next hour. Do not loop calls to build a database: use the file products | docs |
| Caching | observations update hourly, forecasts daily. Cache for an hour | docs |
| Terms | AirNow Data Use Guidelines (a PDF we could not open). The data is preliminary | not verified |

Show it live with "Data: AirNow". Do not store it per address.

## 8. Schools, hospitals, fire, police and post offices

| Source | Point query or file | Fields | Licence | Checked |
|---|---|---|---|---|
| **School districts** (NCES EDGE, SY 2024-25, TIGER 2025) | `GET https://services1.arcgis.com/Ua5sjt3LWTPigjyD/arcgis/rest/services/School_Districts_Current/FeatureServer/0/query?geometry={lon},{lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=false&f=json` (the Census Geocoder also returns Unified, Elementary and Secondary School Districts) | district GEOID (`LEAID`, not verified), name | public domain; annual | docs |
| **Public schools** (NCES EDGE, 2024-25) | `https://nces.ed.gov/opengis/rest/services/K12_School_Locations/EDGE_GEOCODE_PUBLICSCH_2425/MapServer/0/query` by `LEAID` or by an envelope around the point | `NCESSCH`, `LEAID`, `NAME`, `STREET`, `CITY`, `STATE`, `ZIP`, `LOCALE`, `LAT`, `LON`, `CD`, `SLDL`, `SLDU`, `SCHOOLYEAR` | public domain; annual | docs |
| **Hospitals** (HIFLD, frozen) | `https://maps.nccs.nasa.gov/mapping/rest/services/hifld_open/public_health/FeatureServer` layer `hospitals` (also urgent care, pharmacies, nursing homes, VHA) | layer ids and fields **not verified** | federal work; frozen 2025 | docs (names only) |
| **Fire and EMS stations** (HIFLD, frozen) | `https://maps.nccs.nasa.gov/mapping/rest/services/hifld_open/emergency_services/MapServer` layers `fire_stations`, `ems_stations`, `psap_911_service_area_boundaries` | ids and fields **not verified** | federal work; frozen | docs (names only) |
| **Police** (HIFLD, frozen) | `.../hifld_open/law_enforcement/MapServer/1` `local_law_enforcement_locs` | `name`, `address`, `city`, `state`, `zip`, `type`, `telephone`, `ori` | federal work; records dated 2004 to 2009 | docs |
| **Post offices** (USPS) | No free open source. USPS sells or licenses its Post Office and Collection Box files under a data licence agreement. The HIFLD "USPS Facilities" record was last modified in October 2022 and has no access URL | - | licensed | docs |

**Recommended.** Schools and districts: live query, and store the district per place. Hospitals, fire and police: the
HIFLD data is old. Prefer OpenStreetMap (`amenity=hospital`, `fire_station`, `police`, `post_office`; ODbL) if the site
already uses OSM-derived places. Otherwise label HIFLD results "2025 snapshot". Post offices: OpenStreetMap
`amenity=post_office`, or the place search we already use.

## 9. Representatives and districts

Google turned down the Civic Information API's `representativeInfoByAddress` and `representativeInfoByDivision` in
April 2025. Its `divisionsByAddress` (OCD-IDs) and Elections APIs stay.

| What | Value | Checked |
|---|---|---|
| Districts | Census Geocoder layers: Congressional Districts, State Legislative Districts - Upper and - Lower (step 1). Free | docs |
| State legislators and US Congress by point | `GET https://v3.openstates.org/people.geo?lat={lat}&lng={lon}` with header `X-API-KEY: {key}` (or `?apikey=`) | docs |
| Fields | `results[].name`, `party`, `current_role.title`, `current_role.org_classification` (upper, lower), `current_role.district`, `current_role.division_id` (OCD-ID), `jurisdiction.name`, `image`, `email`, `openstates_url` | docs (an example payload) |
| Key | free, from `open.pluralpolicy.com/accounts/profile/`. Env var `OPENSTATES_API_KEY` | docs |
| Limits | rate limited since 2020; the numbers are not published | docs |
| Licence | public domain dedication; no attribution needed (appreciated); do not imply endorsement | docs (via a guide that quotes the terms) |
| No key, bulk | `https://unitedstates.github.io/congress-legislators/legislators-current.json` (CC0): members of Congress by state and district | docs |

Governors and mayors are not in `people.geo`. **Recommended:** join Congress from `congress-legislators` (CC0, store
it) by state and district from the geocoder. Call Open States live only for state legislators, or store its bulk
people data per district. Officials change at elections, so refresh weekly.

## 10. Transit and walkability

| Source | Access | Key fields | Licence | Checked |
|---|---|---|---|---|
| **Transitland v2** (Interline) | `GET https://transit.land/api/v2/rest/stops?lat={lat}&lon={lon}&radius={m}&apikey={key}` (radius up to 10 km); also `/routes`, `/departures` | `stop_name`, `onestop_id`, `stop_id`, `geometry`, `place` | free Explorer plan is non-commercial, 5,000 REST requests a month; attribution required; Transitland terms. Env var `TRANSITLAND_API_KEY` | docs |
| **Mobility Database** (MobilityData) | catalog CSV `https://files.mobilitydatabase.org/feeds_v2.csv`, with each feed's `location.bounding_box` and `latest.url` | provider, feed URL, bounding box | catalog metadata CC0; each feed has its own terms | docs |
| **EPA National Walkability Index** (2021, 2019 block groups) | bulk `https://edg.epa.gov/EPADataCommons/public/OA/WalkabilityIndex.zip`; service `https://geodata.epa.gov/arcgis/rest/services/OA/WalkabilityIndex/MapServer` | `NatWalkInd`, `GEOID10`, `GEOID20`, `D2B_E8MIXA`, `D3B`, `D4A`, ranked parts, `TotPop` | CC0, storable | docs |

5,000 Transitland calls a month is too few for live lookups. **Recommended:** from Mobility Database, find the feeds
whose bounding box holds each place. Build per-place transit facts in bulk: agencies, stop count within 800 m of the
centre, routes, and peak frequency. Store them. Use Transitland live only for a member's own place page, cached for a
day. Store walkability per block group, and roll it up to tract and place (population weighted).

## 11. Demographics (Census ACS)

| What | Value | Checked |
|---|---|---|
| Endpoint | `GET https://api.census.gov/data/2024/acs/acs5?get=NAME,{vars}&for=tract:{tract}&in=state:{ss}%20county:{ccc}&key={key}`; data profiles at `/data/2024/acs/acs5/profile` (variables `DP02`, `DP03`, `DP04`, `DP05`) | base URLs: docs. The tract `for`/`in` form is **not verified** (it is on the Supported Geography page) |
| Key | the user guide says a key must be used with all data queries. Free from `https://www.census.gov/data/developers/api-key.html`. Env var `CENSUS_API_KEY` | docs |
| Limits | 50 variables a query | docs |
| Licence | public; storable | - |
| Freshness | the 2024 5-year release is the newest (data years 2020 to 2024); one release a year | release list: docs |

**Store per tract and place:** population, median household income, median age, owner share, median gross rent, median
home value, share without a car, commute mode, and broadband subscription (`B28002`). Keep the margins of error.
Refresh once a year.

## Spain and the EU (for later)

| Need | Source | Notes |
|---|---|---|
| Geocode and areas | **CartoCiudad** (IGN, CNIG): `/geocoder/api/geocoder/candidates`, `find`, `reverseGeocode?lon=&lat=` on cartociudad.es | Returns `muniCode`, `provinceCode` and `comunidadAutonomaCode`. Code is EUPL-1.2; check the data licence. Docs checked |
| Statistics | **INE** JSON API: `https://servicios.ine.es/wstempus/js/{ES\|EN}/{function}/{input}` | For example `DATOS_TABLA`. Auth and licence not stated on the page |
| EU regions | **Eurostat GISCO** NUTS (`gisco-services.ec.europa.eu`, feature service and the distribution API) | Point to NUTS 0 to 3 |
| Air quality | **EEA** download service (`aqportal.discomap.eea.europa.eu`) | Bulk station data |
| Not yet researched | Catastro (parcels), MITECO flood zones (SNCZI), the Spanish broadband coverage map, utility distributors by postcode | Research them before building |

## Recommended design

### A street lookup (live, nothing stored)

1. **Geocode** with the Census Geocoder `geographies/onelineaddress`, `layers=all`. Timeout 6 s. If it fails, try the
   site's existing geocoder, then `geographies/coordinates` with that point. Keep the point in memory for the request
   only.
2. **Fan out in parallel** with the point. Each call has a 4 s timeout and its own error. A slow source never blocks
   the page:
   - Electric (NCCS layer 26), gas (NCCS layer 29), water (EPA `Water_System_Boundaries/0`), flood (FEMA NFHL `28`),
     school district (NCES `School_Districts_Current/0`). These are point-in-polygon queries; use
     `returnGeometry=false` and only the fields above.
   - AirNow current (key), cached for an hour by a rounded point (about 1 km).
3. **Read our own stored facts** by the GEOIDs from step 1 (tract, place, county, districts). This needs no outside
   call: hazards (NRI), walkability, demographics (ACS), broadband summary (FCC), representatives, transit, trash hauler,
   crime by agency, EIA-861 utilities for the county.
4. **Show** one card per topic. Each card shows the provider name and website, the source and its date, and a plain note
   where the data is modelled or old (water modelled boundary; HIFLD "2025 snapshot"; flood "not mapped"; crime
   "reported by {agency}"). A failed source shows "couldn't check right now", never an empty answer.
5. **Privacy.** Do not log the address, the point or the responses. Send only the point to third parties, never the
   member's id. Cache outside answers by source and rounded point (polygon answers about 100 m, AirNow about 1 km), in
   memory, for at most a day, and never with the address.

### Facts to store per place (through the open data repository)

All sources here are public domain or CC0, unless a note says otherwise. Each fact records its source URL, date and
method (the data repository's rule).

| Level | Facts | Source | Refresh |
|---|---|---|---|
| Tract | NRI risk and per-hazard ratings; ACS profile; walkability (rolled up from block groups); share in an SFHA (bulk, later) | FEMA NRI, Census ACS, EPA | yearly |
| Tract or county | broadband: provider count, best technology, share at 100/20 Mbps or better, 5G carriers | FCC BDC bulk (check the FCC terms first) | twice a year |
| County | electric utilities (EIA-861), gas LDCs (from the polygons, as names) | EIA, HIFLD snapshot | yearly |
| Place (city) | trash hauler and lookup link; police agency (ORI) and yearly offense rates; school district(s); water systems serving it (by PWSID, named) | research, FBI CDE, NCES, EPA | yearly; crime monthly to yearly |
| District | members of Congress, state legislators | congress-legislators (CC0), Open States | weekly |
| Place | transit agencies, stop count, frequency | Mobility Database feeds | quarterly |

### Keys

| Env var | For | Needed when |
|---|---|---|
| `CENSUS_API_KEY` | ACS data API (bulk job) | bulk only |
| `DATA_GOV_API_KEY` | FBI Crime Data Explorer (an api.data.gov key; the site's existing `NPS_API_KEY` may also be an api.data.gov key, which works across api.data.gov services) | bulk only |
| `AIRNOW_API_KEY` | AirNow current air quality | live |
| `OPENSTATES_API_KEY` | state legislators | live or bulk |
| `TRANSITLAND_API_KEY` | stops near a place | optional |
| `FCC_BDC_USERNAME`, `FCC_BDC_API_TOKEN` | broadband bulk files | bulk only |

The geocoder, the ArcGIS layers (EPA, FEMA, NCES, NCCS), EIA-861, NRI, walkability, congress-legislators and the Mobility
Database catalog need no key. Keys live only in the environment.

### Before building

- Run each sample URL above once and record the real field names. Nothing here was run live.
- Read the FCC Public Data API Swagger file and the FCC API terms. Read the AirNow Data Use Guidelines and the Transitland
  terms.
- Decide on OpenStreetMap or HIFLD for hospitals, fire, police and post offices.
- Watch HIFLD Next and EIA for a maintained electric and gas territory layer to replace the frozen mirror.
