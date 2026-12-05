<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Travel-ready: visas, entry, moving, business and emergencies, for every country

5 Dec 2026 · Status: **Backlog** (deep research first, next session). Builds on [authorities.md](authorities.md),
[moving.md](moving.md), [level-country.md](level-country.md), [level-region.md](level-region.md),
[trip-circles.md](trip-circles.md) and [trip-projects.md](trip-projects.md).

## Problem

Planning a trip, a move or a business abroad starts with "can I go, what do I need, how long does it take, and who
helps if something goes wrong". The answers depend on who you are (your passports and visas) and where you're going,
they change often, and they're scattered across governments, embassies, airlines and paid databases. Group trips are
worse: each person's answer differs.

## What we build

| # | Slice | What a member sees | Effort |
| --- | --- | --- | --- |
| TR1 | Deep research | Sourced research (in `docs/research/`) on visa, entry, residence, business and emergency data: official sources per country, open datasets, licences, how fresh each is | M |
| TR2 | Authorities for travel | Per country: immigration authority, visa portals (e-visa, ETA), consulates and embassies abroad, health and customs authorities; in the data repository, each with its official page ([authorities.md](authorities.md) format) | L |
| TR3 | Traveler profile | Private: citizenships held, visas and residence permits held (type, country, valid until), home country; only the member sees it, deletable any time | S |
| TR4 | Entry check | For a profile and a destination: visa-free, visa on arrival, e-visa, ETA or visa needed; allowed stay; passport validity; vaccinations; each with its source and checked date, and "confirm with the official page before you go" | M |
| TR5 | Group trips | In a trip circle, each member's entry check against the trip's countries; others see only "ready", "needs a visa" or "check", never a passport or citizenship | S |
| TR6 | Step by step | Per visa type: requirements, documents, fees, process steps, typical timeline, where to apply; turned into dated tasks in the trip plan (apply by, appointment, collect) | M |
| TR7 | Country guides | Per country and region: Visiting, Moving there (residence routes, registration, healthcare, banking, tax), Doing business (company registration, permits, tax registration, hiring), each with the authority and official page per step | L |
| TR8 | Insurance | Travel and medical insurance: what a destination requires (some visas require cover), what a traveler's home cover does abroad, types of cover and what to look for; general information with sources, never a recommendation of a provider or financial advice | M |
| TR9 | Emergency information | Per country: emergency numbers, the traveler's own embassy or consulate there (from their profile), what consular help covers and doesn't, health and police processes, helpful NGOs and nonprofits; available offline in the trip | M |
| TR10 | Best places | Per country and region: canonical "best places to visit, to live, to start a business", each list with its method and sources (no paid rankings) | M |

## Data and licences

- **Visa requirements:** the destination government's official pages are the authority, linked with a checked date.
  Wikipedia's "Visa requirements for X citizens" tables are stored for breadth under **CC BY-SA 4.0** (attribution
  and share-alike), kept as their own layer, never mixed into our CC0 data. Wikidata facts are CC0. IATA Timatic and
  commercial passport indexes are paid or closed: link only, never stored, never paid for.
- **Authorities, emergency numbers, NGOs:** official pages and open data, in the data repository (CC0 for our own
  research of public facts), each value with its source.
- **Freshness:** visa rules and emergency details are re-checked often; a stale value says so.
- Every page says this is information, not legal, immigration, medical or financial advice.

## Privacy

Traveler profiles are private to the member, encrypted at rest, never in public pages, digests, the API or exports to
others, and never used for ranking. Group trips show only a status per member. Deleting the profile deletes it
everywhere. Immigration status is never inferred.

## Not doing

Booking or selling visas, insurance or services; agent referrals or commissions; storing passport numbers or scans.

## Success

A member can see, for each person in a trip circle, what they need and by when, with the official page for each step;
every country has visiting, moving, business and emergency sections with sources.
