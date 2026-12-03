<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Place safety (crime and public safety)

3 Dec 2026 · Status: **Partial**: countries show the World Bank homicide rate; US states carry the researched
`violent_crime_rate`; the street lookup shows the guide's `safety` section (police, fire, emergency authorities) where the
archive has them. Agency crime rates, county and city sections are backlog. Not to be confused with the member safety
feature (last seen, Check In, `server/features/safety.ts`). · Feeds: [street-lookup.md](street-lookup.md), [place-pages.md](place-pages.md)

## Problem

Policy from [the competitor research](../research/competitors.md) (item 8): state and agency level only, with year and
reporting coverage; link to the agency's own map; no grades or address scores. Redfin and Realtor.com dropped crime
data over bias concerns; national data covers about 83% of people.


"How safe is it?" is asked of every city and street. Most answers are a colour or a grade from a private model, often
unfair to poorer neighbourhoods and impossible to check. We should answer with who keeps the place safe, the official
reported rates, their year and their limits, and no score.

## Users and jobs

- **Mover:** "Reported crime here compared with the state and the US."
- **Resident:** "Which police agency covers my address, and the non-emergency number."
- **Traveller:** "Is this country's homicide rate high, and what does the government advise?"

## Scope

**In:** the agency covering a point (city police, sheriff, campus, tribal where public), fire service, emergency
management; agency-level violent and property crime rates per 100,000 by year (FBI); trend over 5 years; state and US
comparison; country rates (World Bank, built) and official travel advisories (link). City open data at neighbourhood
level only where the city publishes it under an open licence (San Francisco, Barcelona), aggregated by neighbourhood and year.

**Not in:** incident maps, "safety scores", "most dangerous" lists, sex offender registries, member reports about places.

## What others do

- **NeighborhoodScout, AreaVibes, Niche:** grades from modelled data; opaque.
- **Crime mapping sites:** incident pins; privacy and bias concerns.
- **FBI Crime Data Explorer:** official, agency level, hard to read.

More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| P1 | Agency at a point | Provider `police` (`street.ts`). There is no official point-to-agency service, so (research): match the Incorporated Place name and state to a city agency in the state's FBI agency list (cached, public domain); else the county sheriff by county name; campus, transit and state police only as "also here". Contacts from the archive (`police` topic). The HIFLD police layer (records from 2004–2009) is not used for this. |
| P2 | Fire and EMS | Provider `fire`: fire district or department covering the point (archive districts with `layer`, else the city or county). |
| P3 | Rates | Agency pages and city/county sections show violent and property crime per 100,000 for the last 5 reported years, with the state and US rates for the same year. |
| P4 | Honest limits | Each rate shows the agency's reporting coverage (months reported) and a fixed sentence: "Reported crimes only; differences in reporting make close comparisons unreliable." A year with incomplete reporting is shown greyed and excluded from trends. |
| P5 | Neighbourhoods | Only where a city publishes incidents openly: counts by neighbourhood and year per 1,000 residents, no pins, no street level, minimum 5 incidents per cell or "fewer than 5". |
| P6 | No score, no worst | No composite safety grade. Fun facts and superlatives never use crime (existing rule). Rankings may weigh crime in profiles (existing). |
| P7 | Countries | Homicide rate (built) plus a link to official travel advisories (US State Department, UK FCDO) for the country, never copied text. |
| P8 | Emergency | Every safety section starts with the emergency number for the country (911, 112) from the archive (`emergency`). |

## Data sources

| Source | What | Licence | Mode |
| --- | --- | --- | --- |
| FBI Crime Data Explorer API (`DATA_GOV_API_KEY`, 1,000 requests an hour; `agency/byStateAbbr/{ST}`; other paths to verify in its Swagger docs) | agency offences, population covered, months reported | US federal, public domain | store, yearly per agency |
| Authorities archive | agencies, contacts, fire districts | CC0, cited | store |
| DataSF police incidents | SF neighbourhood counts | PDDL (confirm) | store aggregates |
| Open Data BCN / Mossos d'Esquadra statistics | Barcelona district figures | CC BY 4.0 / confirm | store aggregates |
| World Bank | homicide rate | CC BY 4.0 | store (built) |
| State Department, FCDO advisories | advice | US public domain / OGL; we link | link |

## Data model

- Claims on places (agency rates attach to the place the agency serves; sheriff to the county with
  `qualifiers.scope = "unincorporated"`): `violent_crime_rate`, `property_crime_rate`, `crime_reporting_months`,
  with `qualifiers.agency_ori`.
- `place_ids` scheme `ori` for agencies matched to places.
- Neighbourhood aggregates: claims `incidents_per_1000` with `qualifiers.category`.

## Code

| Change | File |
| --- | --- |
| Loader | `server/features/placesafety.ts` (new): FBI CDE pull per state (agencies, yearly summaries) in the reference tick; city open data aggregates for SF |
| Providers | `placesafety.ts` exports `police`, `fire`; `street.ts` registers them and drops the guide `safety` fallback once they cover a place |
| Settings | `services.fbi_cde` in `server/config.ts` `ENVIRONMENT`; key `DATA_GOV_API_KEY` via `env()` (the research notes the existing `NPS_API_KEY` may already be an api.data.gov key); `mise run docs` regenerates `docs/environment.md` |
| Web | `web/src/components/place/Safety.tsx` |

## API

`POST /api/v1/public/street` (Safety group), `GET /api/v1/public/place/:slug/section/safety`, open API `getPlaceSafety`.

## Web

Emergency number first; who covers it with numbers; a small line chart of rates against state and US with a table; the
limits sentence; neighbourhood table where available. No red/green colouring.

## Privacy and abuse

Aggregates only, minimum cell of 5. No incident locations. No member-contributed safety reports about places.

## Costs

FBI API is free with a key (rate-limited); about 18,000 agencies yearly. Small.

## Plan

1. Agencies and rates for Florida and California; Vero Beach police and Indian River County sheriff (P1, P3, P4, P8).
2. Fire districts for seeds; SF neighbourhoods; Barcelona districts (P2, P5).
3. Nationwide; country advisories (P7).

## Acceptance tests

**Unit** (`tests/placesafety.test.ts`)
- A point in unincorporated Indian River County returns the sheriff; one in Vero Beach returns the city police.
- A year with 6 months reported is flagged and excluded from the trend.
- A neighbourhood cell with 3 incidents shows "fewer than 5".
- No response includes a field named `score` or `grade`.

**Browser**
- Vero Beach page Safety: emergency number, agency with phone, rates chart with table alternative and the limits sentence.

## Open questions

- [ ] Show the FBI's NIBRS detail (offence types) or only the two totals? Proposed: totals first.
- [ ] Spain: Ministry of the Interior crime balance by municipality (Balance de Criminalidad) licence to confirm.
