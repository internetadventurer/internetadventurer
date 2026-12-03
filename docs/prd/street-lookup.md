<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Street lookup (type a US address, see everything about it; nothing kept)

3 Dec 2026 · Status: **Backlog** (the guide sets a `street_lookup` flag for US places; no lookup exists) ·
Depends on: [claims-and-sources.md](claims-and-sources.md), [place-model.md](place-model.md) ·
Sections from: [utilities.md](utilities.md), [connectivity.md](connectivity.md), [hazards.md](hazards.md),
[safety.md](safety.md), [schools.md](schools.md), [representatives.md](representatives.md), [authorities.md](authorities.md)

## Problem

People moving, renting or buying ask the same questions about one address: who picks up the trash, who supplies power,
gas and water, which internet and mobile providers serve it, is it in a flood zone, which schools, who represents it,
who is the police. The answers exist in a dozen public datasets, each with its own map and lookup. Nobody puts them on
one page, and the sites that come close keep the address and sell the lead.

## Users and jobs

| User | Job |
| --- | --- |
| Renter or buyer | "Before I sign: flood zone, internet, schools, trash day." |
| New resident | "I just moved in: who do I call to start power, water and trash?" |
| Traveller or remote worker | "Will I have real internet and mobile signal here?" |
| Developer (API) | "Resolve an address to districts and providers without storing it." |

## Scope

**In:** any US street address, a dropped pin, or "use my location"; every section listed below; contacts; a print
view; a link to the place pages above it. Coverage: US deep. Outside the US the box explains coverage and links to the
country or city page.

**Not in:** parcels, owners, sale prices, tax bills for a parcel, crime incidents at an address, school ratings we
compute ourselves, anything that needs a paid API, saving or sharing a lookup on our servers.

## What others do

| Product | What | Gap |
| --- | --- | --- |
| Realtor sites (Zillow, Realtor.com, Redfin) | flood factor, schools, noise, some broadband | address stored and tied to listings and leads; scores from private vendors |
| FCC National Broadband Map | providers at a location | broadband only |
| FEMA Flood Map Service Center | flood zone at an address | flood only, hard to read |
| Census Geocoder | districts for an address | raw codes, no names or contacts |
| Utility-finder sites | "who is my provider" | lead generation, often wrong for municipal utilities |

Our position: one page from public data, every line sourced, nothing kept.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| L1 | Three ways in | An address box, "Use my location" (asked only on press) and a map pin. All three end at a point plus, for an address, the matched address text. |
| L2 | Geocode | A US address is matched by the Census Geocoder (`geographies/onelineaddress`, current benchmark and vintage). No match: show the closest candidates; none: say "We couldn't find that address. Try the street and ZIP, or drop a pin." |
| L3 | Where you are | State, county, city (or "unincorporated <county>"), census-designated place, county subdivision, ZIP (ZCTA), tract, neighbourhood (Who's On First, where loaded), each linking to its page. |
| L4 | Home and utilities | Electric, gas, water, sewer and trash: provider name, kind (municipal, co-op, investor-owned, district, franchise hauler), phone and start-service link, how sure we are ("in territory", "territory overlaps: check with both", "researched for this city"). From [utilities.md](utilities.md). |
| L5 | Internet and mobile | Fixed providers that report service in the census block, with technology and maximum advertised speeds; mobile carriers with 4G/5G outdoor coverage at the point; a link to the FCC map for this location. From [connectivity.md](connectivity.md). |
| L6 | Hazards | FEMA flood zone at the point (with what the zone means and the insurance requirement in plain words), the tract's National Risk Index ratings for the top hazards, wildfire risk, storm surge or evacuation zone where published. From [hazards.md](hazards.md). |
| L7 | Safety | Which police agency and fire service cover the point, their non-emergency numbers, and the agency's reported crime rates with the year. No incident maps, no "safety score". From [safety.md](safety.md). |
| L8 | Schools | School districts (unified, elementary, secondary) and the public schools nearest the point by level, with NCES ids and links to the state's report card. Assigned schools only where the district publishes zones we may use. From [schools.md](schools.md). |
| L9 | Representatives | US House district and member, both US senators, state senate and house districts and members, county commission district and city council district where researched, each with a contact link. From [representatives.md](representatives.md). |
| L10 | Who to call | One list of every contact on the page (authority, utility, agency), deduplicated, with phone, website and hours where the source shows them. |
| L11 | Every line sourced | Each value has its `Provenance` line; layers name their release; live values say "shown live". |
| L12 | Nothing kept | The address and the point are never written to Postgres, R2, the cache, analytics, `api_requests`, `security_events` or logs. Proven by test (see below). |
| L13 | No address in URLs | The address travels only in a POST body. The page URL stays `/places/lookup`. A pin or location lookup also posts the point. |
| L14 | Our server sees as little as possible | When the Census Geocoder answers the browser directly (CORS), the browser geocodes and sends only the point; otherwise the server proxies the address with logging off for that route. Outbound calls after geocoding send only the point or a census GEOID. |
| L15 | Partial answers | Each section loads independently with its own timeout (4 s); a failed source shows "not available right now" and the rest of the page still renders. |
| L16 | Print and save | "Print or save as PDF" uses the browser's print stylesheet; nothing is generated on the server. |
| L17 | Rate limits | 20 lookups per 10 minutes and 200 per day per network address (`security.ts` RULES, keyed on a salted hash of the address, never the lookup); over the limit says when to try again. |
| L18 | API | Developers call `POST /api/external/v1/lookup` with a key; same no-keeping rules; counted in `api_usage` without the body; 600 an hour per key by default. MCP tool `lookup_address`. |
| L19 | Outside the US | A non-US point or address says "Street lookup covers the United States today" and links to the country, region or city page that covers the point (from the reference). |
| L20 | Accessible and mobile | Works with keyboard and screen reader; results announce section by section; usable at 320 px wide. |

## Data sources

| Source | Used for | Licence | Mode |
| --- | --- | --- | --- |
| US Census Geocoder | address to point and census geographies (state, county, place, tract, block, districts) | US federal, public domain | live (nothing kept: we keep nothing from a lookup anyway) |
| Census TIGER layers (R2) | point-in-polygon for pins and location, without the geocoder | public domain | store |
| Utilities layers | see [utilities.md](utilities.md) | mostly public domain | store |
| FCC Broadband Data Collection | see [connectivity.md](connectivity.md) | public | store (by block and H3 cell, never Fabric locations) |
| FEMA NFHL | flood zone at the point | public domain | live (point query) |
| FEMA NRI | tract hazard ratings | public domain | store |
| NCES | schools and districts | public domain | store |
| Legislators (congress-legislators, Open States) | members by district | CC0 | store |
| Authorities archive (internetadventurer/data) | trash, police, fire, local contacts | CC0 release, each value cited | store |

## Data model

Nothing per lookup. The lookup reads:
- R2 layers through `layers.at()` ([claims-and-sources.md](claims-and-sources.md));
- `places`, `claims`, `place_ids` for names, links and agency crime rates;
- the open data release (authorities, districts with `covers: part` and `lookup_url`).

## API

| Route | Body | Answer |
| --- | --- | --- |
| `POST /api/v1/public/lookup` | `{address}` or `{lat, lng}` or `{lat, lng, matched}` | `{where, sections: {utilities, internet, hazards, safety, schools, representatives, contacts}, sources}`; `Cache-Control: no-store` |
| `POST /api/v1/public/lookup/section/:id` | `{lat, lng, geoids}` | one section, for lazy loading and retries |
| `POST /api/external/v1/lookup` | as above | the same, with a key (open tier) |

Handler: `server/routes/lookup.ts` (new, thin). Logic: `server/features/lookup.ts` (new): `geocode()`,
`where()`, then each section's `forPoint()` from its feature module (`utilities.ts`, `connectivity.ts`, `hazards.ts`,
`placesafety.ts`, `schools.ts`, `representatives.ts`), run with `Promise.allSettled` and per-section timeouts.
`server/app.ts`: the lookup routes skip the body-logging and analytics middleware; `server/errors.ts`: a problem from
these routes never includes the request body.

## Web

| Part | File |
| --- | --- |
| Page `/places/lookup` (public) | `web/src/routes/Lookup.tsx` (new); route in `web/src/router.tsx` |
| Address box (also embedded on place pages and the guide) | `web/src/components/place/AddressBox.tsx` (new): `autocomplete="off"` except street-address on the lookup page only, no history |
| Browser geocode | `web/src/lib/geocode.ts` (new): Census Geocoder from the browser when allowed, else POST to our proxy |
| Result sections | reuse `web/src/components/place/*` from [place-pages.md](place-pages.md) with a `point` prop |
| Print view | `@media print` rules in `web/src/index.css` |

The page says, above the box: "We don't keep the address you type, or where it is. It's sent to the US Census Bureau
to find it on the map, and nowhere else."

## Privacy and abuse

- **Threat: we become a record of who looked up which home.** Mitigation: L12–L14; no server cache keyed by point; the
  rate-limit key is a salted hash of the network address with a 1-day window; Vercel logs show the path only.
- **Threat: someone scrapes us as a free aggregate geocoder.** Mitigation: L17, the open API needs a key above the
  browser limit, Vercel firewall challenge mode on bursts, and the data itself is public anyway.
- **Threat: stalking (who lives here).** We show nothing about people: no owners, residents or members. Members' data
  never appears in a lookup.
- **Threat: wrong answer causes harm (flood zone, provider).** Each section says how sure it is and links to the
  official lookup; flood answers say "for insurance, use FEMA's official map".
- **Third parties:** the Census Bureau sees the address (stated on the page); FEMA sees the point.
- The privacy policy (`/privacy`) and `/legal` data flows (`web/src/lib/dataflows.ts`) gain the lookup.

## Costs

- Census Geocoder and FEMA NFHL: free, no key. Respect their limits; back off on 429.
- R2 reads for layers: free egress; a lookup reads roughly 1–5 MB of row groups. Function time about 1–2 s.
- At 10,000 lookups a month this is under $5 of compute. Cost mode `minimal` turns the lookup off with a plain message.

## Plan

1. **Seed slice:** Vero Beach and San Francisco addresses: where (L3), representatives (federal), flood (live), FCC
   providers by block, electric territory; nothing-kept tests (L12–L14).
2. Water, gas, trash (researched cities), schools, NRI, safety agencies; contacts list.
3. Every state for the layer-backed sections; trash and local contacts grow with the authorities archive.
4. Open API and MCP tool (L18).

## Acceptance tests

**Unit** (`apps/site/tests/lookup.test.ts`, stand-ins for the geocoder and FEMA in `tests/fake-census.ts`, `tests/fake-fema.ts`)
- A Vero Beach address resolves to Florida, Indian River County, Vero Beach, its tract and congressional district,
  with every section present or explicitly `unavailable`.
- An address in unincorporated Indian River County says "unincorporated" and lists the county's sheriff, not a city police.
- A San Francisco address returns the city and county of San Francisco once, not twice.
- **Nothing kept:** run 50 lookups, then assert no new rows in any table (`select` counts over every table), no R2 puts
  (spy), no `console.*` output containing the address or coordinates, and `api_requests`/`ui_daily` unchanged.
- A failed FEMA call yields `hazards.flood = {unavailable: true}` and the rest succeeds.
- Over 20 lookups in 10 minutes answers 429 with `Retry-After`.
- A Barcelona point returns `{outside_us: true, place: <Barcelona slug>}`.

**Browser** (`apps/site/e2e/lookup.spec.ts`)
- Type a Vero Beach address, see each section fill in, see a source line on each value, the URL stays `/places/lookup`
  (no query string), print view hides navigation. Keyboard only: reach every section. axe passes.
- "Use my location" is asked only after the button press (geolocation permission prompt mocked).

## Open questions

- [ ] Does the Census Geocoder allow CORS from our origin? If yes, browser geocoding is the default (L14).
- [ ] Autocomplete: Census has none. Do we offer none (privacy-first), or self-hosted address suggestions later from
      OpenAddresses for the seed states? Proposed: none in v1.
- [ ] Do we let a member save a lookup to their own private places? Proposed: later, as an ordinary private place, with
      a clear "this one is kept" note.
- [ ] Spain: CartoCiudad (IGN) can geocode Spanish addresses; see [spain-catalonia.md](spain-catalonia.md).
