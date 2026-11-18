# Trips, tours and planning

**Promise:** *From what you haven't seen yet to a plan you can follow, alone or with friends, at the best time to go.*
**For:** members planning a weekend, a holiday or a life list; groups of friends and families planning together.
**Why it matters:** the history is the past; planning is why people come back. Every plan ticks itself off when the next import shows you went, which closes the loop no other app closes.
**Success:** trips planned, trips taken (planned stops later imported as visits), tours started and finished, group trips with every member contributing.
**Cost:** planning runs on our own data and open data; AI drafts are optional (the member's own key, the Mac ops app, or an admin-capped budget).

Status: **Live** today · **Built** in the code, live with the next deploy · **Next** in the coming phases · **Later** after the apps.

## Trips found in your history (`/trips`) · Live
- **How:** runs of days away from home, with journals, photos, routes, who you were with, share links and Google Maps hand-offs.
- **Built:** every import source, not only Foursquare: checkins, visits (stays found in trackers' points and file
  imports, and visits added by hand; a visit during a checkin adds nothing) and located photo-library photos (one per
  day and ~10 km), each trip saying what it was found in. A finished file import has its visits found at once (a few
  seconds' worth) and the rest nightly before its points are compacted (`visits.fromImports`, cursor per import).
  Edits stay apart from what was detected: an edited or shared trip is anchored by its dates, so when a rerun finds it
  with a different first record it keeps its id, name, hiding, merge and share link; splits remember their time; "Back
  to what we found" undoes a trip's edits (`server/features/trips.ts`, `server/features/visits.ts`).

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
- **Built (part two):** NPS designations as sources (national battlefields and military parks, historic sites and
  historical parks, national monuments; Wikidata classes by label, each stop noting its designation); OpenStreetMap
  route relations through the configured Overpass service (the Appalachian, Pacific Crest and Continental Divide
  trails, the Blue Ridge Parkway), cut into ~40 km (or 20 km) stretches in order from the route's start and matched
  along their own points, kept only as sampled points while the `osm_routes` source is at "store"; both refresh
  through the collections queue (90 days, failures retried hourly). Michelin-starred restaurants from the reference's
  Wikidata award records, scopable to a country, each stop linking to the Michelin Guide (link only). Tours tick from
  visits of any age, so an old Google Timeline import counts without reading the Parquet months.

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

## Group trips with shared profiles · Built
- **What:** "plan a trip with three of my friends": pick friends from your circles, and the planner proposes when and where.
- **How:** each friend shares their profile at the level they choose (taste, gaps, home city, dates that work). The planner finds places none of you have seen that most of you want, a meeting point that's fair to every home city, and dates that fit everyone's availability and the best season, then drafts days with every stop explained. Friends vote, swap stops and add their own; the plan is shared live.
- **On the trip:** a shared checklist; check-ins tick it for everyone who was there; a group recap at the end.
- **Edge cases:** a friend on another server (federated circles); a friend who shares nothing (planned around, never inferred).
- **Built:** the planner shares a trip with whole circles or single connections (only people connected both ways);
  everyone on it edits the agenda and the checklist and votes on stops, only the planner changes the trip and who's on
  it, anyone can leave. Each traveller sees the others only as far as the others' own circles allow: nothing, the
  trip's countries they've been to, their home city, or which stops (`server/features/planner.ts`,
  `circles.grantFor`). The page refreshes every 30 seconds.
- **Built (part two)** (`server/features/groupplan.ts`, `server/routes/plan2.ts`):
  - **Proposals:** a fair meeting point (the city that keeps the longest trip from anyone's home shortest), places
    near the trip none of the travellers has been to (landmarks, notable places, community favourites and your own
    saved places), and windows of the trip's length inside the dates each traveller gave, scored by the best season,
    crowds and public and school holidays. Homes and visits of others come only from their circles' grant to you
    (home city at "city", visits at "place"); people who share nothing, or give no dates, are planned around.
  - **Your dates on a trip:** each traveller lists the dates that work (or copies their holiday windows), shared with
    that trip only (`trip_prefs`).
  - **On the trip:** check-ins from the day before to the day after tick the agenda's stops for everyone, with who was
    there; each traveller can turn their own ticking off.
  - **The recap:** after the last day, stops done (and by whom), the route between them, what was missed, the most
    voted stops done, and who planned what.
  - **Friends on other servers:** remote followers placed in the planner's circles are listed with a read-only link
    the planner sends them (days, places and times; never people, notes or votes; only a hash of the token is kept;
    a new link replaces the old, and it can be turned off). Nothing is sent to other servers.

## Planner: agendas and checklists (`/plans`) · Built
- **How:** a destination and dates; suggestions from tours, lists, your saved places, Wikivoyage listings and community picks; drag places into days; walking or driving order; a printable day checklist; open any day in Google Maps; save the trip to your Drive as KML for My Maps and Google Earth; or export KML, GeoJSON, GPX or CSV.
- **Built:** a trip from a destination and dates (or a number of days), from a saved route plan (its legs become days,
  its flights and stays become bookings) or from a tour (its stops become ideas); day-by-day agendas of stops, notes
  and travel with times, moving between days, ordering a day by route and opening it in Google Maps; checklists
  (packing, bookings, to do); downloads as CSV, KML, JSON and GeoJSON (and Google Earth, My Maps and Drive through the
  export menu); print; offline: the service worker keeps the last copy and changes made offline wait on the device
  until the connection is back (`web/src/routes/Plans.tsx`, `server/features/planner.ts`).
- **Built (part two):** GPX (every stop a waypoint, each day a route); ideas from the destination's Wikivoyage
  listings (name, kind and coordinates as facts, linking to the article, credited CC BY-SA, held a few hours in memory,
  descriptions never read into the app) and community picks nearby (2+ explorers); drag and drop of agenda items
  within and between days, with the arrow buttons and day menu for the keyboard; the AI draft
  (`server/features/tripideas.ts`): shown only when `ANTHROPIC_API_KEY` is set, the cost mode allows paid extras and
  the month's metered AI spend is under `ai.monthly_usd`. Each call reserves its worst case (prompt size and
  `max_tokens` at the `ai.*_usd_per_mtok` prices) atomically in `service_quota` "ai_cents", then settles to the
  reported usage; a failed call gives it all back. The model gets only the trip's stops (names and coordinates) and
  dates; the draft is shown to apply or discard, never written on its own.
- **Research:** each stop collects its sources (Wikivoyage and Wikipedia with credit, official pages, links members cite). An optional AI drafts days from those open sources and cites every line; it never reads or stores paywalled or restricted text.

## Seasons and the best time to go · Built
- **What:** where people from each region go each month, when the community visits any place, and the best time to go.
- **Questions it answers:** where Europeans go in August; where Californians go in summer; where New Yorkers escape to in winter; long weekends from your city; ski season; spring break; cherry blossom in Kyoto.
- **How:** opted-in members' imports grouped by home region and month (shown only above a minimum group size), climate normals from Open-Meteo, and public and school holidays from Nager.Date and OpenHolidays. The planner suggests dates, flags peak crowds and school holidays, and can plan around your own holidays.
- **Built:** climate normals from Open-Meteo (five years of daily weather, stored as a sourced claim on each place,
  a few places a day, wanted places first); each approved member's checkins per city and month published with their
  community stats and shown only for three or more explorers; the best months, quieter months and months to avoid on
  place pages, tour pages and in the planner, which also flags crowds and public holidays (Nager.Date) on the trip's
  dates (`server/features/seasons.ts`, `web/src/components/BestTime.tsx`).
- **Built (part two):** where people from a region (or a country) go each month (`/seasons`, `seasons.whereFrom`):
  each approved member's home is the city of their published city months they check in at most; a destination shows
  only when three or more people from the group went, and the group needs three. School holidays from the OpenHolidays
  API on a dated plan and in the date proposals; its database is ODbL, so by default (`openholidays` at "live") it's
  fetched, credited and kept 12 hours in memory, stored as claims only at "store", and not fetched at "link". Your own
  holidays: a private list (`member_holidays`, row-level security) on the planner's front page, each stretched over the
  weekends and public holidays of your home country into a trip window, and usable as a group trip's dates.
- **Not yet:** "where Californians go" (homes by state: the published city months carry only the country).

## Next journeys (`/journeys`) · Live
- **How:** the regions left to explore, with every stop explained; becomes the entry point to the planner.

## Later
- Live trip sharing (a link that follows the trip), trip reels, printed books, and the watch: check in at a stop and see friends nearby.

## Clean-up · Built
- Members' tours go with their account (a cascade); their stops have no owner column, so the account deletion removes
  stops left without a tour at once (`tours.dropOrphanStops`) and the clean-up's "Stops of deleted tours" rule
  (`storage-audit.ts`) catches anything else. The migration clears the ones already left behind.
