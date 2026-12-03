<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Cost of living

3 Dec 2026 · Status: **Partial**: countries have the World Bank price level; US states and 25 metros carry BEA Regional
Price Parities, median home value, median gross rent and household income (researched criteria); moving compares prices
with home. Counties, towns, neighbourhoods and Spain are backlog.

## Problem

Cost is the second question after "is it nice". Numbeo is the habit, and its terms forbid copying (it is `link` in
`sources.yaml`). We can answer most of it from public data: price parities, rents, home values, taxes and utility prices.

## Users and jobs

- **Mover:** "What would my life cost in Vero Beach compared with San Francisco?"
- **Remote worker:** "Rent for a one-bedroom here."

## Scope

**In:** BEA RPP (states, metros, nonmetro parts of states); HUD Fair Market Rents by bedroom (counties and metro areas);
ACS median rent, home value, income, housing cost burden (tract, place, county); property tax effective rate (built for
states) and county millage (archive); electric price (utilities PRD); sales tax; a "cost index" table that shows parts,
never one invented number. Spain: INE housing and price data; Barcelona rents from Open Data BCN or the Generalitat's
rental index where licensed. Numbeo and similar: link cards only.

**Not in:** live listing prices, Zillow or Redfin data, groceries baskets we price ourselves.

## What others do

Numbeo and Nomad List crowdsource prices (link-only for us); BestPlaces and NeighborhoodScout sell indexes from private data; Zillow and Redfin show listings. Census Reporter shows ACS plainly. We show parts with sources, no invented index. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| CL1 | Parts, not a score | The section shows each part (price parity, rent by bedrooms, home value, income, tax, electricity) with its own source and year; any combined comparison is the existing moving/rankings method with weights shown. |
| CL2 | Every US county and town | FMR by bedrooms for every county; ACS rent, home value and income for every place and tract (margins of error kept and shown on hover). |
| CL3 | Compare with home | Signed-in members with a home city see each figure next to home's (the moving feature's logic). |
| CL4 | Affordability line | "Median rent is 31% of median household income here (US: 30%)" only when both figures exist for the same year. |
| CL5 | Link cards | Numbeo, Nomads.com, Walk Score as reference cards (`link` mode), never values. |
| CL6 | Spain | Barcelona and Catalonia show rent and price figures from sources whose licence allows storing. |

## Data sources

| Source | Licence | Mode |
| --- | --- | --- |
| BEA Regional Price Parities | public domain | store (built for states and metros) |
| HUD Fair Market Rents | public domain | store |
| Census ACS 5-year (B25064, B25077, B19013, DP04) | public domain | store |
| EIA-861 electricity prices | public domain | store |
| INE, Idescat, Open Data BCN | CC BY 4.0 or open reuse (confirm INE) | store |
| Numbeo, Nomads.com | link only | link |

## Data model

Claims: `fmr_0br` … `fmr_4br`, `median_gross_rent`, `median_home_value`, `median_household_income`,
`rent_burden_share`, each with `qualifiers.moe` where ACS. Loaded by the ACS job in [demographics.md](demographics.md).

## Code

`ops/jobs/us/acs.py` (shared with demographics), `server/features/costs-of-living.ts` (new; not `costs.ts`, which is
hosting cost control), `web/src/components/place/Cost.tsx`, `canonical.ts` "Cost of living" theme (exists, empty for
small places).

## API

`GET /api/v1/public/place/:slug/section/cost`; open API `getPlaceCost`.

## Web

Bars for rent by bedrooms, a line for each figure with year and source, compare-with-home when signed in.

## Privacy and abuse

Home comparison uses the member's own home, computed on request, never stored beyond today's trip data.

## Costs

ACS and HUD are free; one yearly job.

## Plan

1. FMR and ACS for Florida and California counties and towns (CL1, CL2, CL4).
2. Compare with home (CL3); all states; Spain (CL6).

## Acceptance tests

- Unit: the affordability line is omitted when rent and income years differ; ACS margins pass through.
- Browser: Indian River County shows FMR by bedrooms with HUD as source and a Numbeo link card without values.

## Open questions

- [ ] HUD Small Area FMRs (by ZIP) for metro areas: worth adding for neighbourhoods?
