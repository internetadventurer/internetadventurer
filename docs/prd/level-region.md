<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: State and region pages

3 Dec 2026 · Status: **Partial** (US states carry 50+ researched criteria with read status, rankings at `/places/best`,
"Who does what"; the authorities are one per state; no county list, utilities regulators, hazards beyond NRI, schools
or representatives) · Template: [place-pages.md](place-pages.md)

## Problem

A state is where most US rules are set (licences, taxes, utilities regulation, schools). The page should be the best
single view of a state, and its guide should cover a newcomer's first month. Catalonia is the Spain seed region.

## Users and jobs

- **Mover:** "Compare Florida with California: taxes, cost, hazards, rules for new residents."
- **Business:** "Form an LLC here: fees, annual report, taxes."

## Scope

**In:** for every US state: counties (list and map), cities, people (ACS), cost (BEA RPP built, HUD FMR), taxes and
business (built criteria), utilities regulators and the main utilities by share, connectivity summary, hazards (NRI,
declarations), schools summary and state report card links, representatives (governor, senators, delegation), climate,
the guide with a first-30-days checklist. Catalonia: comarques, Idescat figures, the Generalitat's authorities.

**Not in:** every state agency (only those that serve the guide's topics).

## What others do

BestPlaces and US News compare states; Tax Foundation covers taxes; state portals cover services. Nobody puts a state's rules, costs, risks and contacts on one sourced page. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| RG1 | Counties | A list and choropleth of counties with population and one chosen measure (switchable), linking to county pages ([place-model.md](place-model.md)). |
| RG2 | Sections | All place-pages sections for the region level render for Florida and California with sources. |
| RG3 | Guide | Florida's and California's guides cover `EXPECTED.region` topics fully, with the checklist ([place-guide.md](place-guide.md)). |
| RG4 | Every state | Every state's guide covers driver licence, vehicle registration, voter registration, income and sales tax, company registration (research batches). |
| RG5 | Compare | `/places/compare` accepts two states and aligns every section. |
| RG6 | Catalonia | Catalonia's page and guide meet RG2 and RG3 with Generalitat and Idescat sources. |

## Data sources

The topic PRDs' sources at state level; BEA RPP, HUD Fair Market Rents, ACS (public domain); Idescat (CC BY 4.0).

## Data model

No new tables; region-level claims from the topic loaders; county children from the place model.

## Code

`web/src/routes/Place.tsx` (region template, counties choropleth with `ChoroplethMap`); `server/routes/discover.ts`
(`compare` for regions); research in the data repository (`authorities/us-*.json`, `runs/`).

## API

Unchanged routes; sections through `section/:id`.

## Web

Counties map near the top; the guide link; compare button.

## Privacy and abuse

Public data. Community figures keep the minimum group size.

## Costs

Research time; no paid data.

## Plan

1. Florida and California to full depth (RG1–RG3).
2. RG4 research for all states; compare (RG5).
3. Catalonia (RG6).

## Acceptance tests

- Unit: the Florida page JSON has every region-level section with provenance (`provenance.test.ts`); the counties list has 67 entries (from the Gazetteer fixture).
- Browser: compare Florida and California and see taxes, cost and hazards side by side.

## Open questions

- [ ] Which single measure colours the counties map by default? Proposed: population density.
