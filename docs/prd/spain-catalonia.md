<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Spain, Catalonia and Barcelona (the next deep coverage)

3 Dec 2026 · Status: **Backlog** (Spain, Catalonia and Barcelona pages exist with the world-level data; authorities
files exist for `es`, `es-ct`, `es-ct-barcelona-province`, `es-ct-amb`, `es-ct-barcelona` with a handful of entries) ·
Sources: [US address data research › Spain and the EU](../research/us-address-data.md)

## Problem

The founder's coverage order: US deep, every other country national, then Spain, Catalonia and Barcelona. Spain's
public data is good (INE, IGN, Idescat, Open Data BCN) but organised differently: provinces and comarques, the
Generalitat's competences, the Àrea Metropolitana de Barcelona for transport, water and waste.

## Users and jobs

- **Foreigner moving to Barcelona:** NIE and empadronamiento, tax residence, healthcare card, schools, utilities, rent.
- **Visitor:** tourist tax, transport, safety, best time.

## Scope

**In:** levels country, autonomous community, province, comarca, municipality, district and barri for Catalonia;
place sections (people, cost, utilities, connectivity, hazards, safety, schools, representatives, climate, transit,
culture); guides for Spain, Catalonia and Barcelona at the US seeds' depth; a Spanish address lookup.

**Not in:** other autonomous communities in depth (national level only), Catastro parcel data per address.

## What others do

Idealista (listings), Expatica and government portals (060, gencat.cat) cover parts; Numbeo for costs (link only). Nobody joins Spanish official data and procedures by place. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| ES1 | Levels | Provinces and comarques (`county` kind), municipalities as `city`, Barcelona's 10 districts and 73 barris as `neighbourhood`, with official outlines where licensed. |
| ES2 | Guides | Spain, Catalonia and Barcelona guides cover their `EXPECTED` topics: NIE, padrón, tax residence, healthcare (CatSalut card), driving licence exchange, company registration, IBI, tourist tax (built rates), waste, water, transport. |
| ES3 | Sections | Barcelona shows every city-level section from Spanish sources; where a section has no Spanish source yet, it is hidden (readers) and a gap (editors). |
| ES4 | Address lookup | `POST /api/v1/public/street` accepts a Spanish address when `cc = ES`: CartoCiudad geocodes; municipality, province and community codes link our pages; providers for Spain are a separate `PROVIDERS_ES` list. Same nothing-kept rules. |
| ES5 | Languages | Names show in Catalan and Spanish where official (Wikidata labels), English on the English site. |

## Data sources

| Source | What | Licence | Mode |
| --- | --- | --- | --- |
| INE (JSON API) | population, prices, housing | open reuse; auth and licence to confirm | store if allowed |
| Idescat | Catalan statistics | CC BY 4.0 (confirm) | store |
| Open Data BCN | districts, barris, schools, culture, waste | CC BY 4.0 | store |
| CartoCiudad (IGN, CNIG) | geocoding, reverse geocoding | data licence to confirm (code EUPL-1.2) | live |
| ICGC / IGN boundaries | outlines | CC BY 4.0 | store |
| Eurostat GISCO NUTS | point to NUTS 0–3 | Eurostat reuse | store |
| SNCZI (MITECO flood zones), CNMC broadband, utility distributors, Catastro | hazards, internet, power | not yet researched | research first |
| Authorities archive (`authorities/es*.json`) | who does what | CC0, cited | store |

## Data model

As the place model (no new tables); `place_ids` schemes `ine`, `idescat`, `nuts`; claims with Spanish sources.

## Code

`server/features/reference-es.ts` (new: levels and outlines), `server/features/street.ts` (country switch; `geocodeES()`
with `services.cartociudad`), `web/src/routes/StreetLookup.tsx` (country picker), data repository research batches for
`authorities/es*.json` and `criteria/` for Spanish municipalities.

## API

Unchanged routes; `cc` in the lookup body.

## Web

Breadcrumbs Spain › Catalonia › Barcelona › Barcelonès; district and barri pages; the lookup with a Spain option.

## Privacy and abuse

Same as the US lookup; CartoCiudad sees the address (stated).

## Costs

Free sources; research time.

## Plan

1. Research the Spain, Catalonia and Barcelona guides to `EXPECTED` (ES2).
2. Levels and outlines (ES1); Barcelona sections (ES3).
3. Spanish lookup (ES4) once the not-yet-researched sources are checked.

## Acceptance tests

- Unit: a CartoCiudad fixture for a Barcelona address resolves to Barcelona, Barcelonès and Catalonia; nothing-kept test reused for `cc = ES`.
- Browser: Barcelona's guide shows padrón, NIE, tourist tax, waste and water cards with sources.

## Open questions

- [ ] CartoCiudad's data licence and limits.
- [ ] Which barri statistics from Open Data BCN can be republished as claims?
