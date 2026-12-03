<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Schools

3 Dec 2026 · Status: **Backlog** (the street lookup names the school district from the Census Geocoder; nothing else) ·
Feeds: [street-lookup.md](street-lookup.md), [place-pages.md](place-pages.md), [place-guide.md](place-guide.md)

## Problem

Families choose where to live by schools. Realtor sites show private ratings (GreatSchools) we may not copy. The public
facts (which district, which schools, enrolment, ratios, the state's own report card) are open but scattered.

## Users and jobs

- **Family moving:** "Which district and schools serve this address, and how do I enrol?"
- **Researcher:** "Public schools in Indian River County, with enrolment and teacher ratios."

## Scope

**In:** school districts (unified, elementary, secondary) with pages; public, charter and magnet schools with NCES ids,
grades, enrolment, student–teacher ratio, free/reduced lunch share, Title I status; the state's report card or grade
(store where the state publishes it openly, else link); private schools (NCES PSS) as a list; colleges (IPEDS) on city
pages; enrolment contacts from the archive (`schools` topic). Spain seed: Barcelona's public schools from Open Data BCN.

**Not in:** our own ratings or rankings of schools, GreatSchools or Niche data (link at most), attendance zones we may
not use, test scores below what states publish.

## What others do

- **GreatSchools:** ratings on every realtor site; licensed.
- **Niche:** grades and reviews; licensed.
- **NCES search tools:** complete, not friendly.

More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| E1 | District at a point | Provider `schools` (`street.ts`) asks NCES EDGE `School_Districts_Current/0` live for the point (or uses the geocoder's district, built as a name) and links its district page by NCES LEA id. |
| E2 | Nearest schools | From NCES EDGE public school locations (2024-25) by `LEAID` or an envelope around the point: the nearest public schools by level (elementary, middle, high) inside the district, with distance, grades and type, labelled "nearest, not necessarily assigned". |
| E3 | Assigned schools | Only where the district publishes attendance zones under an open licence (layer per district); otherwise the district's school-finder link from the archive. |
| E4 | District pages | `/place/<district>` (kind `school_district`, parent the county or state): schools, enrolment, spending per pupil (NCES F-33), contacts, enrolment how-to. |
| E5 | State report cards | Florida school grades and California Dashboard indicators shown as the state publishes them, with year and link; mode decided per state in `sources.yaml`. |
| E6 | City and county sections | Number of public, charter and private schools; districts serving the place with share of area; colleges. |
| E7 | No ranking | Schools are never ranked or scored by us. |

## Data sources

| Source | What | Licence | Mode |
| --- | --- | --- | --- |
| NCES Common Core of Data (CCD) | public schools and districts | public domain | store |
| NCES EDGE (school locations, district boundaries) | points and boundaries | public domain | store |
| Census TIGER school districts | boundaries (same as geocoder) | public domain | store |
| NCES Private School Survey | private schools | public domain | store |
| NCES F-33 finance | spending per pupil | public domain | store |
| IPEDS | colleges | public domain | store |
| Florida DOE school grades, California School Dashboard | state ratings | state publications; confirm terms | store or link |
| Open Data BCN | Barcelona schools | CC BY 4.0 | store |

Endpoints: [US address data research](../research/us-address-data.md) section 8. Competitor research item 13: schools
as facts and links, no grades.

## Data model

- `places.kind` adds `school_district` (id `us:lea:<NCES id>` or Wikidata).
- `schools` (new, shared): `nces_id`, `name`, `lea_id`, `type` (regular, charter, magnet, private), `grades`, `lat`,
  `lng`, `enrolment`, `ratio`, `frl_share`, `title_i`, `website`, `year`, `source_id`. About 130,000 rows: fits Postgres.
- Claims for state ratings on schools: keyed `school:<nces_id>`.

## Code

`ops/jobs/us/nces.py` (new) or a loader in `server/features/schools.ts` (new; CCD files are small enough for the
reference tick); providers `schools` registered in `street.ts`; `web/src/components/place/Schools.tsx`; district pages
through `Place.tsx`.

## API

`POST /api/v1/public/street` (Schools group); `GET /api/v1/public/place/:slug/section/schools`;
`GET /api/v1/public/school/:nces_id`; open API `listPlaceSchools`, `getSchool`.

## Web

District card, three nearest schools by level, a list with filters on district pages, state rating badges with year.

## Privacy and abuse

Schools are public institutions; no student data below published aggregates. Counts under 5 show as "fewer than 5".

## Costs

Small: CCD and EDGE yearly.

## Plan

1. CCD, EDGE and districts for Florida and California; provider `schools` (E1, E2).
2. District pages and city sections (E4, E6); state ratings (E5).
3. Nationwide; open attendance zones where districts publish them (E3); Barcelona.

## Acceptance tests

**Unit** (`tests/schools.test.ts`)
- Nearest-by-level returns at most one of each level inside the geocoder's district, never outside it.
- A school with enrolment under 5 in a subgroup shows "fewer than 5".
- No answer contains `rating` from a source in `link` mode.

**Browser**
- Lookup a Vero Beach address: district linked, three nearest schools, "not necessarily assigned" label.

## Open questions

- [ ] Florida school grades and California Dashboard: confirm republishing terms.
- [ ] Do district pages deserve sitemap entries (about 13,000)? Proposed: yes.
