<img src="../assets/banner-research.svg" alt="Research: what we found, and where it came from." width="100%" />

# Two journeys, one record

5 Dec 2026. What the two kinds of member need, what rivals do, and the gaps to close first. It builds on
[competitors and completeness](competitors.md) (3 Dec) and doesn't repeat it. Read against `docs/vision.md`, the PRDs,
`web/src/router.tsx`, `web/src/lib/hubs.ts` and `apps/mobile/`.

**The news that changes priorities:** Foursquare was bought by the ad-tech firm Infillion in September 2026, and Swarm
has about 94,000 monthly users ([Fast Company, 23 Oct 2026](https://www.fastcompany.com/91628350/foursquare-swarm-infillion)).
A history that reads without Foursquare is now the most urgent thing we can offer check-in members.

## The vision, in one paragraph

Internet Adventurer is the member-owned record of a life's places: one merged archive of check-ins, visits, trails,
photos and trips that outlives any app, says where every fact came from, is shared at the precision the member chooses,
and can be read by any tool the member authorizes. It works like a library, not a bookshop: a private layer (each
member's places, private by default, exportable in full) and a public layer (open knowledge about places, built on open
data and improved by people who have been there). AI is a client of both, not the product.

## Journey 1: the check-in tracker

Wants everywhere recorded, with streaks, stats and a complete record; often 100,000+ check-ins over 15+ years.

| Step | Today | Missing or weak |
|---|---|---|
| Lands signed out | `/` (PublicHome) | No "bring your history" promise up front, no sample record |
| Signs up | `/authentication/signup`, then approval | The wait comes before any value; let imports start while pending |
| Brings history | Swarm sync with push; Takeout, Timeline, GPX, KML, GeoJSON, CSV, Arc, Strava, photos | The Foursquare export-file rescue with venue snapshots (H3); the Timeline rescue page and two-phone merge (H1, H2) |
| Sees the archive | `/checkins`, `/location`, `/timeline`, `/explore` | Speed at 100k+ unproven (now measured: see [archive performance](../prd/archive-performance.md)); one hour can count four times across sources |
| Reads stats | Home, `/story`, `/atlas`, `/passport`, `/days-per-country`, `/year`, `/habits`, `/progress` | Spread over 13 pages; only the longest-ever streak, no current streak |
| Checks in daily | `/check-in`; the phone app | The app isn't in the stores; no offline queue or background recording |
| Keeps the habit | `/day`, memories, badges | No completeness view; nothing proposes filling a gap from photos or points |
| Keeps it for good | Full export; backups to the member's own bucket | No published schema or round trip (X1-X3) |

## Journey 2: the place explorer

Wants interesting places, the best things to see, how to live well somewhere, and what other travellers know.

| Step | Today | Missing or weak |
|---|---|---|
| Lands signed out | `/worlds-best`, `/places/world`, `/places/heritage`, `/places/parks`, `/places/trails`, `/tours`, `/seasons` | No search-first "Where to?"; discovery sits among many links |
| Looks up a place | `/place/$slug` and its guide | No ranked "best things to see"; thin local life (services, customs, events, who to call) |
| Saves places | `/lists`, "to go" on `/explore`, `/journeys` | No one-tap save on public pages; no save from a link |
| Plans | `/plans`, `/weekend` | Plans don't tick off when an import shows you went |
| Learns from others | Published journeys, community facts, explorer counts | Recommendations from circles (CS4) |
| On the ground | Mobile web; the app's nearby check-in | No places tab or "near me" in the app |
| Comes back | `/wonders`, `/places/trails`, `/tours`, streets | Good: collections are where the two journeys meet |

## Rivals

| Product | Best at | We lack | We already do better |
|---|---|---|---|
| Swarm | One-tap check-ins, streaks, auto trips; ~94k monthly users, sold to Infillion | App in the stores, current streak, check-ins suggested from photos | Full export, many sources, open ids, circles, no ad business |
| Polarsteps | Automatic trip tracking, reels; Plus €29.99 a year | Automatic recording | Decades of history, sources, no paid tier |
| Been, Visited | Country and region maps, posters; freemium | Posters | Filled from real history, no paywall |
| Fog of World, Superlocal | Fog of war, explored % per city; paid | Background recording, explored % | Fog from every source, free |
| CheckSync | Read-only Swarm stats, "due for a visit" | "Due for a visit" | Not tied to one source |
| Google Timeline | Effortless recording, now on-device only | Automatic recording | Web access, rescue from exports |
| Dawarich | Self-hosted location history | OwnTracks, live tracking | Place identity, circles, nothing to host |
| Wanderlog, TripIt | Shared plans, booking import; Pro tiers | Booking import (kept out on purpose) | Plans tied to real visits |
| Atlas Obscura, Wikivoyage, Lonely Planet | Curated places, open guide | A sourced "best things to see" | Every fact sourced, free |
| Strava, Komoot, AllTrails | Heatmaps, routes, trail reviews; paywalls growing | Route planning | Free, open, no lock-in |
| Mapstr, Beli, Corner | Saving, ranking, save from links | Save from a link, pairwise ranking | No pin limits, history behind every pin |

Rivals charge for depth (offline maps, replays, limits) and two changed owners in 18 months. "Free, open, and can't be
sold out from under you" is a real position.

## The reimagined UI

Five top-level items, sorted by job:

1. **Home**: today, for you.
2. **Map**: one map; visited in beacon, to-go in sky-ink; fog, heatmap and the time slider as layers.
3. **Record** (tracker): stats, timeline, trips, completeness, streaks, progress, photos, export.
4. **Discover** (explorer): search, the world's best, place pages from country to neighbourhood, collections, parks,
   events, plans and saved lists; the living-here tools (who serves this address, licences, moving) live here.
5. **Circles**: people, recommendations, community, privacy, safety.

Account, admin, editorial and developers sit in the avatar menu. One action button per view: Check in (Home, Map, place
pages), Save (Discover), Import (an empty Record).

## Gaps, ranked

Impact on each journey (H/M/L), effort S (days) / M (weeks) / L (a month or more). All fit the vision (open, free,
private by default, no paid data) unless noted.

| Gap | Tracker | Explorer | Effort |
|---|---|---|---|
| Foursquare export-file rescue with venue snapshots (H3) | H | L | M |
| A record that stays fast at 100k+ | H | L | M |
| Completeness calendar, current streak, gap proposals | H | L | M |
| One visit, many witnesses (MW1-MW4) | H | L | L |
| Canonical place pages with "living here" and best things to see | L | H | L |
| Parks everywhere, deep in the US | L | H | M |
| Official annual events and holidays per place | L | H | M |
| Recommendations from circles (CS4) | L | H | M |
| One-tap save; save from a link | L | H | M |
| The app in the stores with an offline queue | H | M | M |
| Five-item navigation, new signed-out home | M | M | M |
| Quiet digest | M | M | M |
| Plans tick off from real visits | L | M | S |
| Explored % per city | M | L | S |

## The top 5 to build first

1. **Foursquare rescue import** ([history-imports.md](../prd/history-imports.md) H3, H5): the export file with a
   venue snapshot per check-in, resumable, no duplicates against the API sync.
2. **A record that stays fast at 100k+** ([archive-performance.md](../prd/archive-performance.md)).
3. **Completeness and streaks** ([completeness-streaks.md](../prd/completeness-streaks.md)).
4. **Canonical place pages: the best of a place and how to live well there** ([living-here.md](../prd/living-here.md),
   with [parks.md](../prd/parks.md) and [events.md](../prd/events.md)): the founder's priority for the explorer.
5. **One visit, many witnesses** ([multi-witness-merge.md](../prd/multi-witness-merge.md) MW1-MW4).

## Sources

- [Fast Company: Foursquare's Swarm sold to Infillion](https://www.fastcompany.com/91628350/foursquare-swarm-infillion)
- [Swarm on the App Store](https://apps.apple.com/us/app/id870161082) · [CheckSync](https://apps.apple.com/app/id6754900820)
- [Aaron Parecki: exporting a complete Foursquare history](https://dev.to/aaronpk/how-to-export-your-complete-foursquare-checkin-history-pkj)
- [Polarsteps summer 2026 release](https://www.polarsteps.com/news/polarsteps-launches-summer-2026-release-new-tools-for-planning-privacy-and-sharing) · [Polarsteps Plus](https://www.polarsteps.com/plus)
- [Google: Timeline on your device](https://support.google.com/maps/answer/14169818) · [Dawarich imports](https://dawarich.app/docs/features/imports/)
- [Fog of World](https://apps.apple.com/app/fog-of-world/id505367096) · [Superlocal](https://apps.apple.com/app/id1290608456)
- [Strava's hiking features](https://the5krunner.com/2026/06/12/strava-hiking-features-ipo/) · [Komoot sold, paywall expands](https://www.cyclingweekly.com/news/route-planning-app-komoot-sold-after-it-expands-paywall-job-losses-could-follow) · [AllTrails Peak](https://techcrunch.com/2025/05/12/alltrails-debuts-a-80-year-membership-that-includes-ai-powered-smart-routes)
- [Mapstr](https://apps.apple.com/us/app/mapstr-save-follow-places/id917288465) · [Beli](https://en.wikipedia.org/wiki/Beli_(app)) · [Corner](https://apps.apple.com/app/id1668282277)
- [Lonely Planet's travel app](https://www.phocuswire.com/news/technology/lonely-planet-launches-travel-app-expands-digital-platform-strategy)
