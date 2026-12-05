<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Neighbourhood life (US)

5 Dec 2026 · Status: **Backlog** · Extends: [schools.md](schools.md), [demographics.md](demographics.md),
[safety.md](safety.md), [transit.md](transit.md), [level-neighbourhood.md](level-neighbourhood.md),
[level-county.md](level-county.md), [cost-of-living.md](cost-of-living.md) · Feeds: [living-here.md](living-here.md),
[street-lookup.md](street-lookup.md)

## Problem

Someone choosing where to live asks the same questions in every city. Which schools serve this street? Where's the
library? Who lives here, what do they earn and where do they work? Is it getting safer? Which companies are big here,
and what is the region known for? The answers sit in a dozen federal datasets, each keyed differently (tracts, ZIP
codes, school districts, counties, continuums of care). Commercial sites stitch them together behind ads and private
scores. We can stitch the open ones together, say where each figure comes from, and leave the judging to the reader.

## Users and jobs

- **The mover:** "Show me what this neighbourhood is like, next to two others, on the things I care about."
- **The parent:** "Which district and schools serve this address, and what does the state say about them?"
- **The job seeker:** "What do people here do for work, which employers are big, and where do they commute?"
- **The curious resident:** "How does my county compare with the state, and what makes this region different?"

## Scope

US first, at four levels: state, county, city, and neighbourhood (an official outline, or the tracts that make it up,
as [level-neighbourhood.md](level-neighbourhood.md) N2 does). Everything is an aggregate that a government or research
body has already published. Nothing is about a person. Other countries follow where their statistics offices publish
the same kinds of tables.

Out of scope: our own scores, grades or "best" lists; anything bought; anything scraped from sites that only allow
links (GreatSchools, Niche, Walk Score, Zillow's listings, Esri Tapestry, Claritas PRIZM).

## Rules that already apply

These come from the PRDs this one extends. They hold here too.

- **Schools are never ranked or scored by us** ([schools.md](schools.md) E7). We show the state's own ratings, as the
  state publishes them, with year and link. A state's own top list may be shown as that state's list.
- **No ranking, fun fact or superlative uses race, ethnicity, religion or sexual orientation**
  ([demographics.md](demographics.md) D5). They are shown as context only, never sorted, filtered or recommended on.
- **No composite safety grade** ([safety.md](safety.md) P6).
- **Margins of error are shown,** and an estimate whose margin passes 30% of its value is greyed with "low reliability"
  ([demographics.md](demographics.md) D3).

## Requirements

### Schools and districts

| # | Requirement | Acceptance criteria |
| --- | --- | --- |
| L1 | Districts by neighbourhood | Each neighbourhood and city lists the school districts that serve it, with the share of its area (and of its people, from 2020 block populations) in each. Built from NCES EDGE district boundaries (2024-25) intersected with the place's outline. |
| L2 | Schools in and near | Public, charter and private schools inside the outline or within 1.5 km, by level, from NCES CCD and the Private School Survey: grades, enrolment, pupils per teacher, free and reduced lunch share. |
| L3 | Attendance zones, honestly | Assigned schools only where the district publishes current zones under an open licence. The federal attendance survey (SABS) stopped at 2015-16, so it is never used as current; the page links the district's own finder instead. |
| L4 | State measures | Each state's own published measures (proficiency rates, graduation rates, the state's rating or grade where it has one) on school and district pages, with year, the state's link, and the state and district values beside it. |
| L5 | State overview | State pages list the measures that state publishes and how it rates schools, and link its report card site. A state that publishes its own ranked list may show it, labelled as the state's. |

### Civic places

| # | Requirement | Acceptance criteria |
| --- | --- | --- |
| L6 | Public libraries | Every public library outlet (main, branch, bookmobile stop) from the IMLS Public Libraries Survey (FY 2024): on the map, in the place's "Around here", and on county pages with the system's visits, circulation, programmes and hours per week. |
| L7 | Community centres | Community and recreation centres from OpenStreetMap (`amenity=community_centre`, `leisure=sports_centre` run by a public body) and Overture, labelled with their source. Counts per 10,000 residents for cities and counties. |
| L8 | Other public places | Post offices, public pools, senior centres and public restrooms where OSM tags them. One list, "free places to be", for every city. |

### People

| # | Requirement | Acceptance criteria |
| --- | --- | --- |
| L9 | Race and ethnicity | ACS 2020-2024 race and Hispanic origin shares down to the tract, area-weighted into neighbourhoods, with margins. Shown as a single bar with the county and state beside it. Never sorted, filtered or ranked on. |
| L10 | Same-sex couple households | The ACS share of couple households that are same-sex, tract up. Labelled as exactly that: the ACS doesn't ask about orientation, and no official small-area figure for it exists. State figures from Gallup or the Williams Institute are linked, not copied. |
| L11 | Religion | County and state only, and linked: the 2020 US Religion Census (its sponsor asks that the data not be redistributed without permission) and PRRI's county estimates. If ASARB grants permission, adherents per 1,000 by tradition become stored county facts. Never at neighbourhood level. |
| L12 | Homelessness | HUD Point-in-Time counts by continuum of care (2007-2025), sheltered and unsheltered, shown on the counties and cities each continuum covers, with "a single night in January" stated. |
| L13 | Health | CDC PLACES (2025 release, public domain) tract estimates for a short set: no health insurance, adult obesity, current smoking, physical inactivity, frequent mental distress. Model-based, said so; never ranked; county and state beside. |

### Money

| # | Requirement | Acceptance criteria |
| --- | --- | --- |
| L14 | Income and poverty | ACS median household income, per-capita income and poverty rate to the tract; Census SAIPE for counties and school districts (the official poverty figures for funding). |
| L15 | Wealth | IRS Statistics of Income by ZIP (tax year 2023): returns by income band, average adjusted gross income, and the share of returns with dividends, capital gains and business income. Shown for the ZIP codes a neighbourhood overlaps, said to be by ZIP. |
| L16 | Mobility | The Opportunity Atlas (Census and Opportunity Insights): for children who grew up in the tract, average adult household income percentile by parents' income. One sentence and a link to the full atlas. |

### Work and companies

| # | Requirement | Acceptance criteria |
| --- | --- | --- |
| L17 | Where residents work, and who works here | LEHD LODES (the November 2026 release): for a neighbourhood, how many residents work in it, where the rest go (top counties and cities), and how many come in to work, by earnings band and industry group. "Live here, work there" as a small flow map. |
| L18 | What people do | ACS occupation and industry of residents, tract up, beside the county and state. |
| L19 | What the region is known for | BLS QCEW (county, by industry, public domain): employment, wages and the location quotient (the industry's share of local jobs against the national share). The top three industries with a quotient above 1.5 become "known for" lines, with the numbers: "Software publishers employ 6.2 times the national share here." |
| L20 | Businesses by industry | Census County and ZIP Business Patterns (reference year 2023; Census has paused 2024 and says so): establishments by industry and size for counties and ZIP codes. |
| L21 | Largest companies | Companies headquartered in the state, county and city from Wikidata (headquarters P159, employees P1128 with its date, industry P452), checked against SEC EDGAR for public companies' business address. Ordered by the employee count Wikidata states, with its year; a company without one is listed by name only. Never "largest employer" (that needs establishment data no open source publishes): "largest companies headquartered here". |
| L22 | Shops by kind | Overture and OSM shops by category and brand within a neighbourhood (groceries, pharmacies, hardware, discount and department stores), counted per 1,000 residents. Shown beside the neighbourhood's income, as two facts side by side. We never say who shops where, or attach a class or a group of people to a brand. |

### Comparing

| # | Requirement | Acceptance criteria |
| --- | --- | --- |
| L23 | Your own weights | `/places/compare` lets a member pick measures and weights (walkability, commute, libraries nearby, income, rent, crime rate, state school ratings) and sorts their shortlist. The weights are theirs, saved privately, and never published as a list. Race, ethnicity, religion, orientation and health are not offered as weights. |
| L24 | Like this one | "Neighbourhoods like this" finds others whose open profile is close on the non-sensitive measures above, nationwide, and says which measures matched. |

## Data sources

| Source | Level | Licence | Mode |
| --- | --- | --- | --- |
| NCES EDGE district boundaries 2024-25, school points; CCD; Private School Survey; SAIPE school-district estimates | district, school | public domain | store |
| NCES SABS attendance zones (2015-16, last edition) | school zone | public domain | not used as current (L3) |
| State report cards (each state's education department) | school, district | per state; confirm terms in `sources.yaml` | store or link |
| IMLS Public Libraries Survey FY 2024 | outlet, system | public domain | store |
| OpenStreetMap | place | ODbL | store counts as derived facts; link features |
| Overture Maps places | place | CDLA-Permissive-2.0 | store |
| Census ACS 2020-2024 5-year | tract up | public domain | store |
| HUD Point-in-Time counts 2007-2025 | continuum of care | public domain | store |
| CDC PLACES 2025 release | tract up | public domain | store |
| IRS SOI ZIP code data, tax year 2023 | ZIP | public domain | store |
| Opportunity Atlas tables (Census) | tract | public domain (Census) | store |
| LEHD LODES 8 | block, rolled to tract | public domain | store (rolled up) |
| BLS QCEW | county | public domain | store |
| Census CBP and ZBP 2023 | county, ZIP | public domain | store |
| Wikidata | company | CC0 | store |
| SEC EDGAR company facts | company | public domain | store |
| US Religion Census 2020 (ASARB), PRRI Census of American Religion | county | copyright, no redistribution without permission | link (store only with written permission) |
| Gallup, Williams Institute (LGBT estimates) | state | copyright | link |
| GreatSchools, Niche, Walk Score, Zillow listings, Esri Tapestry, Claritas PRIZM | various | proprietary | link or nothing |
| EPA EJScreen | tract | removed by EPA in Feb 2025; unofficial copies only | not used |

Walkability is in [transit.md](transit.md) T3 (EPA National Walkability Index). Crime is in [safety.md](safety.md).

## Data model

Facts are claims (`claims-and-sources.md`) on places. Tract values live as Parquet layers in R2 by vintage and are
rolled into neighbourhoods, cities and counties when a vintage loads (area-weighted, or 2020 block-population-weighted
where the outline cuts tracts; the method is stated on the page). New place kinds: `school_district`, `school`,
`library`, `continuum_of_care`. LODES flows are stored as tract-to-county counts only.

## Loading

Each source is a data job ([ops/jobs/](../../ops/jobs/)) run in Vercel Sandbox like the places jobs: download, roll
up, write Parquet to R2, post the place-level claims to the app. Monthly checks for a new vintage; most sources change
yearly.

## Privacy and abuse

- Everything is a published aggregate. Nothing names, locates or profiles a person.
- Sensitive measures (L9-L13) are context only: no ranking, sorting, filtering, recommending, comparing weights or fun
  facts, and they never feed "like this one". Their section says where the figure comes from and what it can't tell you.
- Small numbers: a tract figure is hidden when the source suppresses it, and greyed when its margin is over 30%.
- No "who lives where" or "who shops where" sentence is ever generated. Two facts side by side are left for the
  reader to weigh.

## Costs

All sources are free. Sandbox runs for loading: a few dollars a year at the posted rates. Storage: tract layers for
the whole US are tens of MB a vintage in Parquet.

## Plan

1. Libraries and community centres (L6-L8): one national file and one OSM extract, quick and useful everywhere.
2. Districts by neighbourhood and schools in and near (L1, L2, L3), then state measures for the states with the most
   members (L4, L5).
3. People and money from the ACS and SAIPE (L9, L10, L14), with the rules above in the same release.
4. Work (L17-L20) and companies (L21): LODES and QCEW first; they answer "what do people do here".
5. Homelessness, health, wealth, mobility (L12, L13, L15, L16).
6. Shops by kind (L22) and comparing (L23, L24).
7. Religion (L11): write to ASARB for permission; links until then.

## Acceptance tests

- A neighbourhood split by two districts shows both, with shares adding to 100%.
- A school page shows the state's measures with year and link, and no grade of ours.
- The library count for a county matches the IMLS file's outlets for that county.
- No page, API answer or fun fact sorts or ranks by race, ethnicity, religion, orientation or health.
- A tract with a suppressed ACS figure shows "not published", not zero.
- "Largest companies headquartered here" shows each company's employee count with its year, or none.
- Comparing never offers a sensitive measure as a weight.

## Open questions

- Which states' report-card terms allow storing measures, and which only linking (the state research queue in the
  data repository).
- Whether ASARB will grant permission for county religion figures.
- Whether to show LODES flows below the county (tract to tract) for large cities, or keep county only for privacy.
