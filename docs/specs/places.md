<img src="../assets/banner-spec-places.svg" alt="Map &amp; places: What it does, for whom, and how we know it works." width="100%" />

**Promise:** *Everywhere you've been, and everywhere you want to go, on one map, ranked, and ready to route.*
**For:** long-time Foursquare/Swarm users with hundreds to tens of thousands of checkins and saved places.
**Why it matters:** Foursquare shows one checkin at a time; this hub shows the whole picture and turns saves into plans.
**Success:** weekly return visits to the hub; routes sent to Google Maps; lists published.
**Cost:** a few cents a member a month. Map tiles are free (OpenFreeMap) or about $1.80 a month for the self-hosted Protomaps planet in R2, the same for any number of members; Mapbox is optional and metered. Open places enrichment is free. Google place links are optional and stop at the daily cap in Admin › Settings. Low-cost mode pauses every paid extra.

Each feature below: the problem, how it works, the edge cases it handles, and the line we'd market it with.

## Explore map (`/explore`)
- **Problem:** "Where have I been, and what did I save but never visit?" has no single answer on Foursquare.
- **How:** every visited place (green) and saved place (blue) on one clustered map, with heatmaps (where you've been,
  what's still to go, best-rated). The tables beside it follow the map: pan and they re-scope to what's in view.
- **Edge cases:** members with 50k+ places (clustering, viewport-scoped tables); no saved places yet (says so and
  explains); private venues hidden; maps that fail to load fall back to OpenFreeMap.
- **Marketing line:** *Your whole world on one map, in green for done and blue for next.*

## Best of (`/best`)
- **Problem:** "What's the best place I know in Lisbon?" requires memory.
- **How:** places ranked by a blend of rating, your visits and popularity, by country, region and city; a leaderboard
  view; publish any ranking back to Foursquare as a list.
- **Edge cases:** unrated venues; ties; regions with one place; publishing when Foursquare rejects writes (shown, retried).
- **Marketing line:** *Your personal guidebook, written by your own checkins.*

## Atlas (`/atlas`)
- **Problem:** counting countries and states by hand is error-prone (Foursquare's state names are free text).
- **How:** venues mapped to countries, admin-1 regions and cities against Natural Earth boundaries; coloured maps and
  percent-of-world stats; exports.
- **Edge cases:** disputed territories, missing states, misspelled regions (normalized), venues at sea.
- **Marketing line:** *Every country, state and city you've set foot in, coloured in for you.*

## Wonders (`/wonders`)
- **Problem:** "How many UNESCO sites have I seen?" nobody knows.
- **How:** your venues matched by distance to curated landmark collections (UNESCO, wonders, national parks...), with
  progress per collection and pictures from Wikimedia.
- **Edge cases:** large sites (radius per site); multiple venues for one site; images missing (placeholder).
- **Marketing line:** *Collect the world's wonders without a single spreadsheet.*

## Tastes (`/tastes`)
- **How:** what you eat and drink by category and country, favourite cuisines abroad vs at home.
- **Marketing line:** *Your travels, by the plate.*

## Next journeys (`/journeys`)
- **Problem:** hundreds of saved places never become trips.
- **How:** saved-but-unvisited places clustered into trips worth taking, ranked, each sendable to Google Maps as a
  route; plans can be saved and published.
- **Edge cases:** saves in remote places (single-stop journeys), routes over Google's waypoint limit (split).
- **Marketing line:** *Turn years of "want to go" into this weekend's plan.*

## Lists (`/lists`)
- **How:** every Foursquare list you made or follow, plus best-of lists the app keeps updated for you on Foursquare.
- **Edge cases:** lists deleted on Foursquare; private lists; write permission off (explained).
- **Marketing line:** *Your lists, kept tidy and kept current.*

## Checkins (`/checkins`)
- **How:** your whole history, searchable and filterable by year, place, category and country; CSV/JSON/KML export.
- **Edge cases:** checkins at deleted venues; time zones (shown in local time); 100k-row histories (server paging).
- **Marketing line:** *Every checkin you ever made, findable in a second.*

## Open places data (supporting)
- Landmark kind, neighborhood and aliases from Overture Maps, Foursquare Open Source Places and OpenStreetMap label
  photos and power search by neighborhood. Monthly; free; only venue coordinates leave the app.
