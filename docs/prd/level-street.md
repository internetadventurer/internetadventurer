<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Street level (famous streets and every street by lookup)

3 Dec 2026 · Status: **Partial** (famous streets with 5+ Wikipedia articles have pages and a collection at
`/places/streets`; any US address answers through the street lookup, phase 1) · Related: [street-lookup.md](street-lookup.md)

## Problem

Two different needs share the word "street". A famous street (Ocean Drive, Las Ramblas) deserves a page. An ordinary
street needs answers, not a page: who serves it, how risky it is. We won't make millions of thin street pages.

## Users and jobs

- **Visitor:** "What is Ocean Drive or Las Ramblas known for, and what's on it?"
- **Resident or buyer:** "What's true along my whole street, not just at my number?"

## Scope

**In:** famous streets (built) gain living sections where the street is in the US (utilities, hazards, connectivity at
its midpoint and along its length); every other street answers through the lookup; a street-level answer summarises a
whole street on request ("along this street": providers and flood zones along it), from a pin or address.

**Not in:** a page per street; storing any looked-up street.

## What others do

Zillow, Realtor.com and NeighborhoodScout answer at an address, keeping the search; Google Street View shows the street. We answer without keeping it, and page only famous streets. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| ST1 | Famous US streets | Pages show utilities, connectivity and hazards sampled at points along the street (every 200 m, max 20 points), with "varies along the street" where answers differ. |
| ST2 | Ordinary streets | No pages. The lookup answers for a point. |
| ST3 | Along this street | In the lookup, "Check along this street" samples the same way using the street's geometry from the Census geocoder's matched TIGER line; nothing kept. |
| ST4 | Progress | The streets collection keeps members' progress (built). |

## Data sources

As the lookup; street lines from TIGER (public domain); Wikidata for famous streets.

## Data model

None new. Famous-street sampled answers are claims with `qualifiers.samples`.

## Code

`street.ts` (`alongStreet(tlid)`); `server/features/discover.ts` (famous-street sections); `Place.tsx` street template.

## API

`POST /api/v1/public/street` with `{along: true}`.

## Web

A "varies along the street" list on famous streets and in the lookup.

## Privacy and abuse

As the lookup: no street or point kept.

## Costs

20 provider calls per "along" request; limited to 5 an hour per network address.

## Plan

1. ST1 for US famous streets in seed cities; 2. ST3.

## Acceptance tests

- Unit: a fixture street crossing two flood zones returns "varies along the street" with both.
- Browser: a famous San Francisco street page shows sampled sections.

## Open questions

- [ ] Is "along this street" worth its cost before phase 3 of the lookup? Proposed: after.
