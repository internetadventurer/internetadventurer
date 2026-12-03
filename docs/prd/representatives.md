<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Representatives

3 Dec 2026 · Status: **Backlog** (the street lookup names the congressional and state legislative districts from the
Census Geocoder, without members) · Feeds: [street-lookup.md](street-lookup.md), [place-pages.md](place-pages.md)

## Problem

"Who represents me?" used to be one call to Google's Civic Information API; Google turned its Representatives
endpoint down in April 2025. The districts are public (Census), and the members are in open datasets, but nobody joins
them for a street, a city and a county with sources.

## Users and jobs

- **Resident:** "My members of Congress, state senator and representative, county commissioner and council member, and how to reach them."
- **Researcher:** "Which districts cover San Francisco?"

## Scope

**In:** US House, US Senate, state upper and lower chambers (members from open data); county commission and city council
districts and members for researched places (archive, official pages); governor and mayor as offices; district pages;
countries: head of state and government from Wikidata. Spain seed: Congreso and Parlament de Catalunya constituencies
(province-based) and Barcelona's mayor and district councillors from official sources.

**Not in:** voting records, campaign finance, ratings, election results (other tools cover them), any political
opinion or ranking.

## What others do

- **Google Civic API:** representatives lookup retired in 2025.
- **Open States, Cicero, Ballotpedia:** strong; Cicero is paid; Ballotpedia's terms limit copying.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| R1 | Federal | Provider `representatives` (`street.ts`) maps the geocoder's congressional district to its member and the state to its two senators, with party as the source states it, office phone and contact form link. |
| R2 | State | State legislators from Open States: bulk people data stored per district (preferred), or `people.geo?lat=&lng=` live with `OPENSTATES_API_KEY` (rate-limited, numbers unpublished); public domain dedication; never imply endorsement. |
| R3 | Local | County commission and city council districts: from archive districts with a `layer` where the county or city publishes boundaries openly; members as office holders only from official pages (link, see [authorities.md](authorities.md) A4). |
| R4 | Neutral | Same fields and order for every member; no photos from campaign sites; party shown as data, never coloured as a judgement. |
| R5 | Fresh | Federal and state members refresh weekly; a vacancy shows "vacant since <date>" when the source says so. |
| R6 | Place sections | City and county pages list every district that covers them, with the share of population in each. |
| R7 | District pages | `/place/<district>` (kind `district`): map, places it covers, member, contacts. |
| R8 | Countries | Head of state and head of government from Wikidata (built as claims where loaded), dated. |

## Data sources

| Source | What | Licence | Mode |
| --- | --- | --- | --- |
| Census TIGER congressional and state legislative districts | boundaries (also behind the geocoder) | public domain | store |
| unitedstates/congress-legislators | current members of Congress, contacts | CC0 | store |
| Open States people data (bulk) and `v3.openstates.org/people.geo` | state legislators (`name`, `party`, `current_role.district`, `division_id`) | public domain dedication | store bulk; live as fallback |
| Google Civic `divisionsByAddress` | OCD-IDs only (representatives endpoints retired April 2025) | Google terms | not used |
| Official county and city sites | local districts and offices | facts cited | store facts, link people |
| Wikidata | heads of state and government | CC0 | store |

Details: [US address data research](../research/us-address-data.md) section 9.

## Data model

- `places.kind` adds `district` (with `qualifiers.district_kind`: `cd`, `sldu`, `sldl`, `county_commission`, `council`).
- `representatives` (new, shared): `district_place_id`, `office`, `name`, `party`, `since`, `contact_url`, `phone`,
  `source_id`, `source_ref`, `as_of`. Replaced in full on each refresh, history kept with `superseded_at`.

## Code

`server/features/representatives.ts` (new): weekly loaders in the reference tick, provider `representatives`;
registered in `street.ts`; `web/src/components/place/Representatives.tsx`.

## API

`POST /api/v1/public/street` (Representatives group); `GET /api/v1/public/place/:slug/section/representatives`;
open API `getPlaceRepresentatives`.

## Web

A list from federal to local: office, name, party as stated, phone, contact link, source and date.

## Privacy and abuse

Public officials in their official role only. No personal addresses or phones.

## Costs

Small datasets, weekly pulls from GitHub raw files.

## Plan

1. Federal members for every district (R1, R4, R5).
2. State legislators (R2); city and county sections and district pages (R6, R7).
3. Local districts for seeds (Indian River County commission, Vero Beach council, San Francisco supervisors) (R3).

## Acceptance tests

**Unit** (`tests/representatives.test.ts`)
- A fixture district `FL-08`-style id maps to exactly one House member and the state to two senators.
- A vacancy renders "vacant since".
- Party never maps to a colour token other than the neutral one.

**Browser**
- Lookup a San Francisco address: House member, two senators, state members, supervisor district, each with a contact link and source.

## Open questions

- [ ] At-large and multi-member districts in some states: confirm Open States' shape covers them.
- [ ] Local office holders' names: store from official pages with a date, or link only?
