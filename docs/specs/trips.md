# Trips, tours and planning

**Promise:** *From what you haven't seen yet to a plan you can follow, alone or with friends, at the best time to go.*
**For:** members planning a weekend, a holiday or a life list; groups of friends and families planning together.
**Why it matters:** the history is the past; planning is why people come back. Every plan ticks itself off when the next import shows you went, which closes the loop no other app closes.
**Success:** trips planned, trips taken (planned stops later imported as visits), tours started and finished, group trips with every member contributing.
**Cost:** planning runs on our own data and open data; AI drafts are optional (the member's own key, the Mac ops app, or an admin-capped budget).

Status: **Live** today · **Built** in the code, live with the next deploy · **Next** in the coming phases · **Later** after the apps.

## Trips found in your history (`/trips`) · Live
- **How:** runs of days away from home, with journals, photos, routes, who you were with, share links and Google Maps hand-offs.
- **Next:** every import source, not only Foursquare; edits kept separately from what was detected.

## Themed tours (`/tours`) · Built
- **What:** a curated, finishable set of places with a map, progress and a suggested order. Examples:
  - Every battlefield and fort in America (NPS battlefields, military parks and historic sites, plus Wikidata battlefields and forts).
  - National parks of the world; every US national park; UNESCO sites in one country; dark sky parks.
  - Route 66 and the great scenic byways; the Camino de Santiago; the Triple Crown trails.
  - Every MLB ballpark; Frank Lloyd Wright buildings; presidential libraries; lighthouses of New England.
  - Michelin-starred places on a road trip (stars as facts from Wikidata and OpenStreetMap, each linking to the guide).
- **How:** each tour is a query over the open place index and designations (Wikidata classes, NPS designations, OSM routes), with its sources credited. Members can fork a tour, make their own, and publish it to the community.
- **Progress:** visited stops tick themselves off from imports and check-ins; a tour page shows what's left, the nearest next stop and the best season.
- **Edge cases:** sites that close or merge (kept with their history); disputed counts (the tour shows its source and date).
- **Built:** thirteen built-in tours in `server/features/tourdefs.ts`: from the collections (every US national park,
  national parks of the world, UNESCO, wonders), from Wikidata (battlefields and forts of America, every MLB ballpark,
  Frank Lloyd Wright, presidential libraries, New England lighthouses, dark sky parks; classes matched by their English
  label, built into `tour_stops` by the collections queue) and curated routes in `server/data/tours.json` (Route 66,
  the Camino Francés). Any built-in tour can be scoped to one country (`/tours/unesco-world-heritage~IT`). Progress
  (`server/features/tours.ts`) ticks stops off from checkins and the member's recent location history, takes hand
  ticks, suggests the next stop (next in order, or nearest from home) and an order for the rest, and marks a started
  tour finished. Members make, fork, edit and publish tours; public tour pages with a map, sources, downloads and the
  best season (`web/src/routes/Tours.tsx`, API in `server/routes/plan.ts`).
- **Next:** NPS designations and OSM route relations as sources; Michelin stars; tours from imported visits older
  than the recent location history (the Parquet months).

## This weekend, for you · Built
- **What:** "the best places I can go this weekend", from your home and your profile.
- **How:** ranks places within a drive or a short flight by: your taste (compare-rankings, the kinds of places you go back to), your gaps (unfinished tours and lists, parks and wonders you haven't seen), the season and weather, holidays and crowds, and what members like you rate highly. Every suggestion says why.
- **Edge cases:** no home detected (ask once); a thin history (fall back to community favourites and open data).
- **Built** (`/weekend`; `server/features/weekend.ts`, `server/routes/discover.ts`, `web/src/routes/Discover.tsx`):
  - **Starting point:** your home from your history, a city saved once (asked when there's no home), or a city picked for this weekend only.
  - **Reach:** close by (80 km), a drive (300 km, the default) or a short flight (1,500 km).
  - **The weekend:** the coming Saturday and Sunday. On a Sunday it's the next weekend.
  - **Candidates:**
    - your saved places you haven't been to;
    - places at least 2 other explorers chose as favourites;
    - notable places, famous streets and neighbourhoods from the place reference you haven't been to (Michelin stars and heritage count);
    - wonders and parks still to tick off.
  - **Ranking:**
    - your taste: the share of your check-ins by kind of place, and "you often go to…" once a kind is 15% or more;
    - distance;
    - the weekend's forecast from Open-Meteo, fetched live and never stored: indoor picks rise when rain is likely, outdoor ones when it's dry and warm;
    - without a forecast, the season.
  - **Why:** every suggestion lists its reasons.
  - **Thin history:** under 20 check-ins, taste is left out.
  - **Members like you** (Built): explorers with a public profile whose published favourites, read as kinds of place, look like your check-ins (cosine of at least 0.8, at least 8 favourites each). Shown only when at least 3 of them exist, and a place only when at least 2 of them chose it; nobody is named.
  - **Seasons, holidays and crowds** (Built): without a forecast, the month's climate normals where the weekend starts (`seasons.ts`) lift outdoor picks in one of the best months and indoor ones in a wet month. Public holidays from Friday to Monday (Nager.Date) are shown, and a Friday or Monday holiday makes a long weekend. On a holiday weekend, or in the month the community crowds in, the most famous places weigh a little less and say why.

## Group trips with shared profiles · Built (sharing and editing)
- **What:** "plan a trip with three of my friends": pick friends from your circles, and the planner proposes when and where.
- **How:** each friend shares their profile at the level they choose (taste, gaps, home city, dates that work). The planner finds places none of you have seen that most of you want, a meeting point that's fair to every home city, and dates that fit everyone's availability and the best season, then drafts days with every stop explained. Friends vote, swap stops and add their own; the plan is shared live.
- **On the trip:** a shared checklist; check-ins tick it for everyone who was there; a group recap at the end.
- **Edge cases:** a friend on another server (federated circles); a friend who shares nothing (planned around, never inferred).
- **Built:** the planner shares a trip with whole circles or single connections (only people connected both ways);
  everyone on it edits the agenda and the checklist and votes on stops, only the planner changes the trip and who's on
  it, anyone can leave. Each traveller sees the others only as far as the others' own circles allow: nothing, the
  trip's countries they've been to, their home city, or which stops (`server/features/planner.ts`,
  `circles.grantFor`). The page refreshes every 30 seconds.
- **Next:** proposing places, a fair meeting point and dates from everyone's profiles; check-ins ticking the shared
  checklist; the group recap; federated friends.

## Planner: agendas and checklists (`/plans`) · Built
- **How:** a destination and dates; suggestions from tours, lists, your saved places, Wikivoyage listings and community picks; drag places into days; walking or driving order; a printable day checklist; open any day in Google Maps; save the trip to your Drive as KML for My Maps and Google Earth; or export KML, GeoJSON, GPX or CSV.
- **Built:** a trip from a destination and dates (or a number of days), from a saved route plan (its legs become days,
  its flights and stays become bookings) or from a tour (its stops become ideas); day-by-day agendas of stops, notes
  and travel with times, moving between days, ordering a day by route and opening it in Google Maps; checklists
  (packing, bookings, to do); downloads as CSV, KML, JSON and GeoJSON (and Google Earth, My Maps and Drive through the
  export menu); print; offline: the service worker keeps the last copy and changes made offline wait on the device
  until the connection is back (`web/src/routes/Plans.tsx`, `server/features/planner.ts`).
- **Next:** GPX; suggestions from Wikivoyage listings and community picks; drag and drop; the AI draft.
- **Research:** each stop collects its sources (Wikivoyage and Wikipedia with credit, official pages, links members cite). An optional AI drafts days from those open sources and cites every line; it never reads or stores paywalled or restricted text.

## Seasons and the best time to go · Built (per place)
- **What:** where people from each region go each month, when the community visits any place, and the best time to go.
- **Questions it answers:** where Europeans go in August; where Californians go in summer; where New Yorkers escape to in winter; long weekends from your city; ski season; spring break; cherry blossom in Kyoto.
- **How:** opted-in members' imports grouped by home region and month (shown only above a minimum group size), climate normals from Open-Meteo, and public and school holidays from Nager.Date and OpenHolidays. The planner suggests dates, flags peak crowds and school holidays, and can plan around your own holidays.
- **Built:** climate normals from Open-Meteo (five years of daily weather, stored as a sourced claim on each place,
  a few places a day, wanted places first); each approved member's checkins per city and month published with their
  community stats and shown only for three or more explorers; the best months, quieter months and months to avoid on
  place pages, tour pages and in the planner, which also flags crowds and public holidays (Nager.Date) on the trip's
  dates (`server/features/seasons.ts`, `web/src/components/BestTime.tsx`).
- **Next:** grouping by home region ("where Europeans go in August"); school holidays (OpenHolidays); planning around
  your own holidays.

## Next journeys (`/journeys`) · Live
- **How:** the regions left to explore, with every stop explained; becomes the entry point to the planner.

## Later
- Live trip sharing (a link that follows the trip), trip reels, printed books, and the watch: check in at a stop and see friends nearby.
