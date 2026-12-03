<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Country pages (every country at national level)

3 Dec 2026 · Status: **Mostly built** (249 countries and territories with Wikidata, World Bank, the frozen Factbook,
UNESCO, parks, trails, researched criteria, rankings and the atlas); gaps listed below · Template:
[place-pages.md](place-pages.md)

## Problem

The founder's coverage rule: US deep, every other country at national level. Country pages are rich on facts but thin
on the practical: authorities exist for Spain and the US only; there is no national section for connectivity, safety
advice, climate, cost or "Working with this country" beyond what the archive holds.

## Users and jobs

- **Mover or remote worker:** "Visa, tax residence, healthcare, banking, driving: how and who."
- **Traveller:** "Emergency number, plugs, money, safety advice, best time."

## Scope

**In:** for every country: a national guide built from the archive (immigration, tax, company, driving, emergency) with
a research target of 6 topics (`EXPECTED.country` in `guide.ts`); national connectivity (World Bank, ITU); climate by
capital and main regions (Open-Meteo normals, built for places with points); cost (World Bank price level, built); safety
(homicide, advisories link); practical facts (emergency numbers, plug types, voltage, driving side, currency, calling
code) from Wikidata; the authorities "How it works" structure for each.

**Not in:** sub-national depth outside the US and the Spain seed (later per country); paid indices.

## What others do

Wikivoyage (practical, unsourced), CIA Factbook (frozen in 2026), Nomads.com and Numbeo (link-only for us).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| C1 | Practical box | Emergency numbers, plug types, voltage, driving side, currency, calling code, time zones, each from Wikidata (P2852, P2853, P2884, P1622, P38, P474, P421) with source. |
| C2 | National guide | Every country's guide shows its structure of government and at least the six `EXPECTED.country` topics once researched; the research queue orders countries by member visits and population. |
| C3 | Connectivity | Fixed broadband and mobile subscriptions (built) plus internet users share. |
| C4 | Climate | Monthly normals for the capital and the three largest cities, with best-time months (built machinery in `seasons.ts`). |
| C5 | Safety | Homicide rate (built), emergency number, links to official travel advisories. |
| C7 | Factbook successor | The CIA ended the Factbook in 2026 (competitor research item 12): every Factbook value is labelled "as of February 2026 (final edition)", and each Factbook field gets a maintained replacement where one is open (World Bank, UN population and SDG data, ITU, Wikidata), shown first once loaded. |
| C6 | Coverage meter | `/open/data/places` shows national coverage by section for every country. |

## Data sources

Wikidata (CC0), World Bank (CC BY 4.0), Factbook frozen (public domain), Open-Meteo (CC BY 4.0), the authorities
archive (CC0, cited), ITU (terms to confirm), official advisories (link).

## Data model

New claims: `emergency_numbers`, `plug_types`, `voltage`, `driving_side`, `calling_code`, `timezones`. No new tables.

## Code

`server/features/reference.ts` (Wikidata properties in the country query); `canonical.ts` (a "Practical" theme);
`web/src/components/place/Practical.tsx` (new); `guide.ts` (country level); research batches in the data repository
(`authorities/<cc>.json`).

## API

Unchanged routes; the canonical record and the guide gain the new fields; open API returns them.

## Web

A practical box near the top of country pages; the guide link.

## Privacy and abuse

Public data only.

## Costs

None beyond the reference tick.

## Plan

1. Practical box (C1); climate for capitals (C4).
2. Research national guides for the 30 most-visited countries by members, then all (C2).
3. Coverage meter (C6).

## Acceptance tests

- Unit (`tests/reference.test.ts`): a fixture Wikidata answer for Spain yields emergency number 112, plug types C and F, right-hand driving, each with source `wikidata`.
- Browser: the Spain page shows the practical box with sources and links to its guide.

## Open questions

- [ ] ITU data licence for republishing.
