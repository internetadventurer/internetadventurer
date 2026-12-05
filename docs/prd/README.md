<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# Product requirements

3 Dec 2026. One PRD per component still to build, and per kind of place data. Each says the problem, who it's for, what
others do, numbered requirements with acceptance criteria, sources with their licence and whether we store, show live
or only link, the data model, routes, files to change, privacy, costs, a phased plan, tests and open questions.

The founder's fixed decisions behind them: place pages are the most complete geo view at every level, every claim
sourced; every state and city gets a "Working with this place" guide; a US street lookup that keeps nothing; US deep
(seeds: Florida, Indian River County, Vero Beach, California, San Francisco), every other country at national level,
Spain, Catalonia and Barcelona next; free data only; private first.

Research behind them: [free US data by address](../research/us-address-data.md) ·
[competitors and completeness](../research/competitors.md) · [two journeys, one record](../research/journeys.md) (5 Dec:
the tracker and the explorer, rivals, the reimagined navigation and the top 5 gaps). How place data is researched and
checked: [research methods](../research-methods.md). Code paths are inside `apps/site/` unless they start with
`apps/`, `ops/`, `sdks/` or `docs/`.

**Status:** Built = live or ready to ship · Phase 1 built = the first slice exists, the PRD covers the next phases ·
Partial = some of it exists · Backlog = not started.

## Earlier PRDs

| PRD | Status |
| --- | --- |
| [MVP and KPIs](product.md) | Built |
| [Check-ins, places, circles and privacy](checkins-circles-privacy.md) | Built |

## Foundations

| PRD | What | Status |
| --- | --- | --- |
| [claims-and-sources.md](claims-and-sources.md) | One provenance shape on every value; layers in R2; live and link modes; stale reports | Partial |
| [place-model.md](place-model.md) | Every place in the world at every level, canonical paths per language, US counties and towns, boundaries | Backlog, phase 1 next |
| [place-pages.md](place-pages.md) | Section order per level, lazy sections, completeness meter | Partial |
| [authorities.md](authorities.md) | Who does what: coverage targets, research queue, authority pages | Partial (format and loader built; data thin) |
| [living-here.md](living-here.md) | Canonical pages from country to neighbourhood: the best of a place, how to live well there, who to call | Backlog |
| [parks.md](parks.md) | Every park in the world; US national, state and local parks in depth | Partial |
| [events.md](events.md) | Public holidays and official, long-standing annual events (no commercial listings) | Backlog |
| [archive-performance.md](archive-performance.md) | Fast at 100,000+ check-ins: budgets, paged lists, rollups | Phase 1 built |
| [completeness-streaks.md](completeness-streaks.md) | Completeness calendar, gap proposals, current streak, opt-in goals | Backlog |

## Guides and lookup

| PRD | What | Status |
| --- | --- | --- |
| [place-guide.md](place-guide.md) | "Working with this place" for every state and city: summary, contacts, first 30 days | Phase 1 built |
| [street-lookup.md](street-lookup.md) | Type a US address, see who serves it and what it's like; nothing kept | Phase 1 built |

## Place data by level

| PRD | Level | Status |
| --- | --- | --- |
| [level-country.md](level-country.md) | Country (every country, national level) | Mostly built |
| [level-region.md](level-region.md) | State and region | Partial |
| [level-county.md](level-county.md) | County | Backlog |
| [level-city.md](level-city.md) | City and town | Partial |
| [level-neighbourhood.md](level-neighbourhood.md) | Neighbourhood | Partial |
| [level-street.md](level-street.md) | Street | Partial |

## Place data by topic

| PRD | Topic | Status |
| --- | --- | --- |
| [utilities.md](utilities.md) | Power, gas, water, sewer, trash | Phase 1 built (live electric, gas and water answers); prices, trash, sewer backlog |
| [connectivity.md](connectivity.md) | Internet, cable, mobile | Backlog (FCC link only) |
| [hazards.md](hazards.md) | Flood, hurricane, wildfire, earthquake, air | Partial (flood at a point; NRI for states) |
| [safety.md](safety.md) | Crime and public safety | Partial (country homicide, state rates) |
| [schools.md](schools.md) | Districts and schools | Backlog |
| [representatives.md](representatives.md) | Who represents a place | Backlog |
| [climate.md](climate.md) | Monthly normals | Partial (fetched, not shown) |
| [cost-of-living.md](cost-of-living.md) | Prices, rent, home values | Partial |
| [demographics.md](demographics.md) | People (ACS) | Partial |
| [culture.md](culture.md) | Heritage, culture, things to do | Built (core); small towns and seasons backlog |
| [transit.md](transit.md) | Transit, walkability, airports | Backlog |
| [rankings.md](rankings.md) | Rankings | Built (countries, states, metros, cities); counties and towns backlog |
| [moving.md](moving.md) | Moving | Partial (countries) |
| [neighbourhood-life.md](neighbourhood-life.md) | US neighbourhoods in depth: districts and schools, libraries, people, money, work, companies | Backlog |
| [spain-catalonia.md](spain-catalonia.md) | Spain, Catalonia, Barcelona in depth | Backlog |

## Members, sharing and platform

| PRD | What | Status |
| --- | --- | --- |
| [map-home.md](map-home.md) | The map home, live activity, timelines, what's popular, the privacy view near home, haunts | Built |
| [history-imports.md](history-imports.md) | Import sources, Timeline rescue, Strava terms | Partial |
| [live-tracking.md](live-tracking.md) | OwnTracks, Overland, background recording, live sharing | Backlog |
| [multi-witness-merge.md](multi-witness-merge.md) | One visit, many sources | Backlog |
| [export-schema.md](export-schema.md) | Published export schema, round trip, legacy | Partial |
| [cited-answers.md](cited-answers.md) | Free questions with citations | Partial (exact patterns built) |
| [digest.md](digest.md) | The quiet digest | Backlog |
| [photos.md](photos.md) | Photos as witnesses, EXIF audit, Commons on place pages | Built (library); rest backlog |
| [circles-sharing.md](circles-sharing.md) | Delay, zone fuzzing, recommendations, overlap | Built (circles); rest backlog |
| [trip-projects.md](trip-projects.md) | Goals, tasks, rules | Partial |
| [federation.md](federation.md) | Arrive, Move, replies | Built (core); rest backlog |
| [developer-platform.md](developer-platform.md) | API, SDKs and MCP for the new data | Built (core); rest backlog |
| [mobile.md](mobile.md) | The phone app | Partial |
| [place-index.md](place-index.md) | Overture, GERS and the concordance | Partial |
| [giving-back.md](giving-back.md) | Last seen open, OSM notes, Wikidata | Partial (Wikidata audit, review queue and bot built; needs the bot account) |
| [trip-dossier.md](trip-dossier.md) | The proactive trip audit: extended private traveller profile (passports, programmes, insurance limits, accessibility, travel style), AI audit, weapons and customs rules per country, niche customs, airport and port pages, leave-home time, getting around, where to go now, scenic flights, drives and sails, best apps per niche, emergency help for any point | Draft, backlog |
| [tours-and-outdoors.md](tours-and-outdoors.md) | More niches (birding, walks, trails, climbing, paddling, boating, fishing, hunting), a tour builder for every major city, interest circles, conditions now, spot pages, trails, governing bodies, access law, guides and packing lists, transit | Draft, backlog |
| [safety-and-emergencies.md](safety-and-emergencies.md) | Outdoor friendliness and search and rescue in the country rankings, crime by place, disasters by region, things going wrong abroad, high-risk travel, getting home, death abroad, insurance | Draft, backlog |
| [sports-explore.md](sports-explore.md) | Explore by sport: niche landing pages (paragliding, surf, sailing, diving, ski, golf…), our own best-of lists at world, country and region level, custom lists, niche journeys (island chains by ferry, sailing routes), niche circles, prepare, paragliding safety | Draft, backlog |
| [adventurers-academy.md](adventurers-academy.md) | Outbound travel (exit, transit, return) and the Adventurers Academy: guides for every kind of traveller, what to do when things go wrong, scenario cards tied to the tools | Draft, backlog |
| [travel-ready.md](travel-ready.md) | Visas and entry for every country by traveler profile, group visa checks, step-by-step processes, moving and business guides, insurance, emergency information | Backlog, TR1 research next |
| [trip-circles.md](trip-circles.md) | Trip circles (date votes, iCal, guests), Explore with friends, themed trips, CC0 hidden gems | Backlog, TC1–TC2 next |
| [assistant.md](assistant.md) | A quiet, owned assistant | Backlog (Later) |

## Recommended build order

Legal risk first, then what the founder fixed (guides and the lookup at seed places), then what makes them true
everywhere, then the member roadmap. Effort: S days, M weeks, L a month or more.

| # | Build | Why now | Effort |
| --- | --- | --- | --- |
| 0a | One CLI, `ia` (TypeScript + citty, `packages/cli`): **built 5 Dec 2026** (admin commands ported; `jobs`, `world`, `wikidata`, `datarepo`, `ops`, `check`, `deploy` added). Left: the Sandbox runner and the remaining mise tasks call `ia` | one way to run everything, locally and in Vercel Sandbox | S |
| 0b | [travel-ready.md](travel-ready.md) TR1 deep research (visa, entry, residence, business and emergency sources and licences), then TR3–TR5 (profile, entry check, group view) | the founder's ultimate-planner ask; research first because rules and licences decide the design | M |
| 0 | [trip-circles.md](trip-circles.md) TC1–TC2 (date decision, iCal feed), after the design draft | the founder's next priority; small builds on the planner | M |
| 1 | [history-imports.md](history-imports.md) H4: Strava terms compliance | legal risk today | S |
| 2 | [claims-and-sources.md](claims-and-sources.md) S1, S11, S13 and the `Provenance` component | every later section depends on it; our clearest edge | S |
| 3 | [street-lookup.md](street-lookup.md) phase 2 with [utilities.md](utilities.md) (live electric, gas, water) and [schools.md](schools.md) E1–E2, plus the nothing-kept test | live point queries need no loaders; the founder's headline feature | M |
| 4 | Research the seed jurisdictions into the data repository ([authorities.md](authorities.md), [place-guide.md](place-guide.md) W15): trash, sewer, police, fire, permits for Vero Beach, Indian River County, San Francisco, Florida, California | the guide and lookup are only as good as the archive | M |
| 5 | [place-model.md](place-model.md) phases 1–2: county kind, Florida and California counties and towns | Indian River County and Vero Beach need pages | M |
| 6 | [representatives.md](representatives.md) R1–R2, [hazards.md](hazards.md) NRI, [demographics.md](demographics.md) ACS, [safety.md](safety.md) agencies | stored by GEOID; completes the lookup's phase 3 | M |
| 7 | [place-pages.md](place-pages.md) section framework and [level-county.md](level-county.md), [level-city.md](level-city.md) seeds | the most complete geo view at seed places | M |
| 8 | [climate.md](climate.md) K1 and [cost-of-living.md](cost-of-living.md) CL1–CL2 | cheap wins with data mostly held | S |
| 9 | [connectivity.md](connectivity.md) after reading the FCC terms | bulk job twice a year | M |
| 10 | [place-guide.md](place-guide.md) phase 3 (summary, checklist) and [moving.md](moving.md) MV2–MV4 | "moving to X" with no leads | M |
| 11 | [place-model.md](place-model.md) all states; [level-region.md](level-region.md) RG4 research for every state | from seeds to the whole US | L |
| 12 | [circles-sharing.md](circles-sharing.md) CS6–CS7, then CS1–CS3 | Polarsteps lessons, then delay and tested zones | M |
| 13 | [export-schema.md](export-schema.md) X1–X3 | vision rank 3 | M |
| 14 | [history-imports.md](history-imports.md) Timeline rescue (H1, H2) | vision rank 2 | M |
| 15 | [transit.md](transit.md), [rankings.md](rankings.md) counties and towns, [level-neighbourhood.md](level-neighbourhood.md) | depth after coverage | M |
| 16 | [spain-catalonia.md](spain-catalonia.md) | the next deep coverage | L |
| 17 | [developer-platform.md](developer-platform.md) DP1–DP4 | apps and assistants get the new data | S |
| 18 | [multi-witness-merge.md](multi-witness-merge.md), [place-index.md](place-index.md), [cited-answers.md](cited-answers.md) | the Next layer of the roadmap | L |
| 19 | [mobile.md](mobile.md), [live-tracking.md](live-tracking.md), [digest.md](digest.md), [photos.md](photos.md), [trip-projects.md](trip-projects.md), [federation.md](federation.md) | members' roadmap | L |
| 20 | [level-street.md](level-street.md), [culture.md](culture.md) small towns, [level-country.md](level-country.md) C1–C7, [giving-back.md](giving-back.md), [assistant.md](assistant.md) | after the rest | L |

## Before any of it ships

- Every source's licence is confirmed against `sources.yaml` in the data repository; a `link` source never feeds a value.
- None of the research's sample queries was run live: each provider's first commit records a real response as its fixture.
- `mise run check` passes (GitHub Actions is paused; pushing `main` deploys).
