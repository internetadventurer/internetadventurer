<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: People (demographics)

3 Dec 2026 · Status: **Partial**: countries carry World Bank and Factbook people figures; places carry Wikidata
population; US states have a few researched figures. US counties, towns, tracts and neighbourhoods have nothing. ·
Sources: [US address data research](../research/us-address-data.md) section 11; competitor research item 10.

## Problem

Census Reporter and Data USA show that plain, sourced figures for every US geography can be free. Our city level is our
weakest (competitor research). We need the core ACS profile for every county, town, tract and neighbourhood.

## Users and jobs

- **Mover:** "How old, how many families, how many own their home, how do people get to work?"
- **Researcher:** "Compare Vero Beach with Indian River County and Florida."

## Scope

**In:** ACS 5-year (2024 release, 2020–2024): population, median age, households, owner share, median household
income, poverty, education, commute mode and time, share without a car, broadband subscription, language at home,
born abroad; with margins of error; for tract, place, county, state, ZCTA (lookup only); neighbourhoods by area weights.
Spain: INE and Idescat municipal figures, Barcelona by district.

**Not in:** race and ethnicity breakdowns as a headline or in any ranking (shown only in a detailed table with the
Census's own categories, no colour scale); individual-level data; predictions.

## What others do

Census Reporter and Data USA show ACS for every geography, free and plain; City-Data and Niche wrap it in ads and grades. We match the first, with context and margins. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| D1 | Core profile | Every US county, place and tract has the core variables with year and margin of error. |
| D2 | Context | Each figure shows the county, state and US values beside it. |
| D3 | Unreliable estimates | A value whose margin of error exceeds 30% of the estimate is shown greyed with "low reliability". |
| D4 | Lookup | The street lookup's `people` provider reads the tract profile by GEOID. |
| D5 | Neutral presentation | No ranking or fun fact uses race, ethnicity or religion. |
| D6 | Spain | Barcelona districts and Catalan municipalities show population, age and born-abroad share from Idescat and Open Data BCN. |

## Data sources

| Source | Licence | Mode |
| --- | --- | --- |
| Census ACS 5-year API (`CENSUS_API_KEY`; 50 variables a query) | public domain | store |
| Census decennial counts (2020) | public domain | store |
| INE, Idescat, Open Data BCN | open reuse with attribution (confirm INE) | store |

## Data model

Claims per place (`population`, `median_age`, `owner_share`, `median_household_income`, `poverty_share`,
`no_car_share`, `commute_minutes`, `broadband_subscription_share`, `born_abroad_share`), `qualifiers.moe`,
`qualifiers.table`. Tracts are not pages: their profile lives in R2 as a layer table (`acs-tracts`, Parquet keyed by
GEOID) read by the lookup and by neighbourhood weighting.

## Code

`ops/jobs/us/acs.py` (new: one yearly pull per state, writes claims files for places and counties and the tract table);
`server/features/demographics.ts` (provider `people`, `forPlace`); `web/src/components/place/People.tsx`.

## API

`GET /api/v1/public/place/:slug/section/people`; in the street lookup; open API `getPlacePeople`.

## Web

A short profile (6 figures with context), then a "more" table. Margins on hover and in the table.

## Privacy and abuse

Published aggregates only.

## Costs

Free key; a yearly job of a few thousand requests.

## Plan

1. Florida and California counties, places and tracts (D1–D4).
2. All states; Spain (D6).

## Acceptance tests

- Unit: a fixture with MOE 40% of the estimate is flagged low reliability; context values come from the parent chain.
- Browser: Vero Beach shows the profile with county, state and US beside each figure.

## Open questions

- [ ] Do we show 1-year ACS for large places (fresher, noisier)? Proposed: 5-year everywhere for consistency.
