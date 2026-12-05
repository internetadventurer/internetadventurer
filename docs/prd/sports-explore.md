<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Explore by sport: niche communities, best-of lists, journeys and safety

5 Dec 2026 · Status: **Draft, backlog** (deep research per niche later). Builds on [trip-circles.md](trip-circles.md),
[travel-ready.md](travel-ready.md), [adventurers-academy.md](adventurers-academy.md), [rankings.md](rankings.md) and
[circles-sharing.md](circles-sharing.md).

## Problem

People travel for what they love: a wave, a thermal, a powder day, a reef, an anchorage, a fairway. Each niche has its
own scattered sites, forums and closed apps, and its own planning needs (season, wind, gear, permits, insurance,
rescue). Nobody ties a niche's places to your own history, your friends who share it, and a trip that checks every
requirement for everyone.

## The niches (first set)

Paragliding and hang gliding · surfing · windsurfing and kitesurfing · skiing and snowboarding · sailing and yachting
· diving and snorkelling · golf · climbing · mountain biking · hiking and trail running. More by demand.

## What we build

| # | Slice | What a member sees | Effort |
| --- | --- | --- | --- |
| SX1 | Deep research per niche | For each niche: what exists (apps, sites, federations, datasets), which data is open and storable, how communities form, the use cases and best tools; published in `docs/research` | L |
| SX2 | Explore by sport | A new section: pick your sports; each niche gets a landing page (map of spots, best-of lists, seasons, journeys, who in your circles does it) | M |
| SX3 | Niche places | Spots per niche with the facts that matter (launch and landing, wind directions, wave type, piste km, dive depth, marina and anchorage, course par), from open data first, members adding the rest (CC0, reviewed, as hidden gems) | L |
| SX4 | Our own best-of lists | Canonical, sourced lists at world, country and region level ("best paragliding in Europe", "world's best dive sites", "best national parks in each state", "best surf spots in Portugal"), each with a published method, minimum counts and the open data behind it; no paid rankings | M |
| SX5 | Custom lists | Members make their own lists per niche, private or shared with a circle or public | S |
| SX6 | Journeys | Niche trips: sailing routes and island chains (with your own boat, chartered, or public ferries only, e.g. Greek and Croatian islands), ski safaris, surf road trips, dive liveaboard regions; each as a themed trip page | M |
| SX7 | Niche circles and group trips | Circles by sport; a group trip checks every member's entry needs (travel-ready), gear, season, skill level, permits and insurance | M |
| SX8 | Prepare | Adventurers Academy track for extreme and outdoor sports: training and certification, gear, weather, insurance that covers the sport, local rules, rescue services | M |
| SX9 | Safety and rescue (paragliding first) | Live location to your circle during a flight or session, a check-in timer ("I should be down by 17:00"), an alert to your circle if you don't check in, and the local rescue numbers and services for that spot; never a replacement for official rescue or devices like PLBs, said plainly | M |

## Local rules, etiquette and deep guides

- **SX10 Local rules and customs** per site, resort and course: dress codes, tee-time and booking norms, surf
  etiquette and localism, lift and piste rules, dive-centre requirements (certification, logbook), site fees.
- **SX11 Deep guides per niche:** doing the sport well, end to end, in the Adventurers Academy; linking to the best
  existing resources, and drawing our own data and guides from them where the licence allows (facts and open data
  stored with sources; closed content linked, never copied).

## Data and licences

Open first: OpenStreetMap (sport and leisure tags, ODbL), Wikidata (CC0), government data (marine parks, ski areas,
airspace where open). Niche databases and apps (e.g. paragliding site guides, surf forecasts, dive logs) are
researched for licence: link out when closed, never paid for. Member-added spots are CC0 and reviewed.

## Safety

Rescue features help a member's circle notice and act sooner; they don't call emergency services by themselves and
can fail (no signal, flat battery). The app says so where they're switched on, and points to the proper devices and
local services. Live location follows the existing circle precision and privacy rules.

## Not doing

Selling trips, charters, gear or insurance; affiliate links; paid data.

## Next (later)

Run SX1 for the first niches (paragliding, sailing, surfing, diving, skiing, golf), then design the Explore by sport
section and one niche landing page in the next-gen UI.
