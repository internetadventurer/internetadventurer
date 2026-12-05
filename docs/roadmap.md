<img src="assets/banner-governance.svg" alt="Roadmap: the plan for the product, the world's places, the data and the project's future." width="100%" />

# Plan and roadmap

4 December 2026. What happens next, in order, for every part of the project. It is a plan, not a promise: Internet
Adventurer is a personal project with no guarantees (see [governance](governance.md)). The product vision behind it is
in [vision.md](vision.md); each feature's requirements are in [prd/](prd/README.md).

## Where things stand

- **Live:** location history import and archive, private-by-default profiles and circles, open place guides for states
  and cities, the street lookup (flood zone, electricity, gas, water, police), open data releases, the developer
  platform (OAuth, SDKs, MCP), five UI languages.
- **Open source:** the code (AGPL-3.0) and the research data (CC0) are public on GitHub.
- **Run by:** Dustin Whittle, personally, with no company behind it.

## Now (December 2026)

| Track | Work | Done when |
|---|---|---|
| Members | **A fast record at 100,000+ check-ins** (phase 1 done, [archive performance](prd/archive-performance.md)): the heavy home from 6.5 MB of data to 67 KB, a lighter public home, every list to the top 10, 100 and 2,000 | The budgets run in the gate |
| Members | **Foursquare rescue import** ([history imports](prd/history-imports.md) H3): Swarm changed owners in September 2026; the export file with a venue snapshot per check-in | Built for check-ins and liked places: a real 108,535-check-in export imports with no duplicates against the sync. Tips, photos and place matching next |
| Members | **Completeness and streaks** ([completeness-streaks](prd/completeness-streaks.md)) | The calendar, gap proposals and the current streak on Home |
| Places | **The world's best** (done, `/worlds-best`) and **living here** ([living-here](prd/living-here.md), [parks](prd/parks.md), [events](prd/events.md)): canonical pages that drill down, the best of each place, how to live well there, who to call | The US seeds complete, every value sourced ([research methods](research-methods.md)) |
| Members | **Your own backups** (done): export everything to your own S3-compatible bucket, now or daily or weekly | A member adds a bucket, sees a test write pass and a backup arrive |
| Places | **Canonical paths, phase 1** ([place model](prd/place-model.md)): `/places/detail/<every admin level>/…` for every place we hold, a path per language, redirects from `/place/<slug>` | Every place page answers at its path, in five languages, with `hreflang` |
| Places | **Schools** ([schools](prd/schools.md)): the district and the nearest public schools by level, live from NCES | The street lookup names them, with their grades |
| Data | Fill the state rules left empty (domicile filing, trust law) and metro statistics from Census tables | `ia-data report` shows them read, each with its source |
| Stewardship | This plan, [governance](governance.md) and the terms say the same thing: a personal project, no guarantees, a foundation as the long-term vision | Published |
| Platform | **Engineering standards** (done, [how we build](engineering.md)): the pre-push gate, engineering workers, a security policy, MCP scopes and 401/403, outbound-address checks, AI limits and evals, accessibility and a first-load budget | Every push passes them |
| Stewardship | **A lawyer's review of the privacy page and terms** ([legal skill](../plugins/ia/skills/legal/SKILL.md)): lawful bases, transfer mechanisms and the complaint right; consent for the browser-stored last-visit date; the liability cap, indemnity and acceptance clauses for EU and UK consumers; which imported place data can be CC0 (Who's On First, Overture); the Anthropic data processing addendum | The privacy page and terms are updated on a lawyer's advice |
| Operations | A **sync-lag figure** and an external uptime probe, so both [service objectives](../ops/docs/incidents.md#service-objectives) are measured; the first restore drills recorded | Both objectives have a number each month |

## Next (first half of 2027)

| Track | Work |
|---|---|
| Places | **Every admin level and town, worldwide** (place model W1–W2): countries, regions, counties and their equivalents, then towns by population, from Who's On First with Wikidata ids |
| Places | **Neighbourhoods everywhere** (W3), and the same sections on every place page in every country (W4) |
| Members | Live location from phones (OwnTracks, Overland), merged with imports into one timeline ([live tracking](prd/live-tracking.md)) |
| Members | A quiet digest of your own travel; trips as projects |
| Data | Connectivity from the FCC National Broadband Map (needs an FCC account and its API terms read); EIA electricity prices; the third-party source licences re-checked |
| Platform | Paths and world places in the API and SDKs; a showcase of apps built on it |
| Operations | Everything to run the project in this repository; costs published monthly on `/open` |
| Stewardship | **Stage 2: donations through a non-profit fiscal host**, once monthly costs justify it. Donations and spending published |

## Later (second half of 2027 and beyond)

| Track | Work |
|---|---|
| Places | The street lookup outside the US (W5): global geocoder, hazard and transit providers, country providers where they exist |
| Members | Federation (ActivityPub check-ins), photos, the safety "last seen" page |
| Data | Giving back: "last seen open" aggregates, OSM notes and Wikidata edits by members from their own accounts |
| Stewardship | **Stage 3: self-funded** (donations cover costs for 12 months, with a 12-month reserve). **Stage 4: an independent foundation** owns the name, domains, code and data tooling, with an elected board and volunteer working groups. **Stage 5: an endowment** for the long term |

## How the plan changes

The plan is reviewed when a piece ships or a decision changes it. Each change is a commit to this file, so its history
is the record. Anyone can propose a change by pull request.
