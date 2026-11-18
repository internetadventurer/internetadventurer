# Trips, tours and planning

**Promise:** *From what you haven't seen yet to a plan you can follow, alone or with friends, at the best time to go.*
**For:** members planning a weekend, a holiday or a life list; groups of friends and families planning together.
**Why it matters:** the history is the past; planning is why people come back. Every plan ticks itself off when the next import shows you went, which closes the loop no other app closes.
**Success:** trips planned, trips taken (planned stops later imported as visits), tours started and finished, group trips with every member contributing.
**Cost:** planning runs on our own data and open data; AI drafts are optional (the member's own key, the Mac ops app, or an admin-capped budget).

Status: **Live** today · **Next** in the coming phases · **Later** after the apps.

## Trips found in your history (`/trips`) · Live
- **How:** runs of days away from home, with journals, photos, routes, who you were with, share links and Google Maps hand-offs.
- **Next:** every import source, not only Foursquare; edits kept separately from what was detected.

## Themed tours · Next
- **What:** a curated, finishable set of places with a map, progress and a suggested order. Examples:
  - Every battlefield and fort in America (NPS battlefields, military parks and historic sites, plus Wikidata battlefields and forts).
  - National parks of the world; every US national park; UNESCO sites in one country; dark sky parks.
  - Route 66 and the great scenic byways; the Camino de Santiago; the Triple Crown trails.
  - Every MLB ballpark; Frank Lloyd Wright buildings; presidential libraries; lighthouses of New England.
  - Michelin-starred places on a road trip (stars as facts from Wikidata and OpenStreetMap, each linking to the guide).
- **How:** each tour is a query over the open place index and designations (Wikidata classes, NPS designations, OSM routes), with its sources credited. Members can fork a tour, make their own, and publish it to the community.
- **Progress:** visited stops tick themselves off from imports and check-ins; a tour page shows what's left, the nearest next stop and the best season.
- **Edge cases:** sites that close or merge (kept with their history); disputed counts (the tour shows its source and date).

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
  - **Not yet:** holidays and crowds (they arrive with the seasons work below), and "members like you".

## Group trips with shared profiles · Next
- **What:** "plan a trip with three of my friends": pick friends from your circles, and the planner proposes when and where.
- **How:** each friend shares their profile at the level they choose (taste, gaps, home city, dates that work). The planner finds places none of you have seen that most of you want, a meeting point that's fair to every home city, and dates that fit everyone's availability and the best season, then drafts days with every stop explained. Friends vote, swap stops and add their own; the plan is shared live.
- **On the trip:** a shared checklist; check-ins tick it for everyone who was there; a group recap at the end.
- **Edge cases:** a friend on another server (federated circles); a friend who shares nothing (planned around, never inferred).

## Planner: agendas and checklists · Next
- **How:** a destination and dates; suggestions from tours, lists, your saved places, Wikivoyage listings and community picks; drag places into days; walking or driving order; a printable day checklist; open any day in Google Maps; save the trip to your Drive as KML for My Maps and Google Earth; or export KML, GeoJSON, GPX or CSV.
- **Research:** each stop collects its sources (Wikivoyage and Wikipedia with credit, official pages, links members cite). An optional AI drafts days from those open sources and cites every line; it never reads or stores paywalled or restricted text.

## Seasons and the best time to go · Next
- **What:** where people from each region go each month, when the community visits any place, and the best time to go.
- **Questions it answers:** where Europeans go in August; where Californians go in summer; where New Yorkers escape to in winter; long weekends from your city; ski season; spring break; cherry blossom in Kyoto.
- **How:** opted-in members' imports grouped by home region and month (shown only above a minimum group size), climate normals from Open-Meteo, and public and school holidays from Nager.Date and OpenHolidays. The planner suggests dates, flags peak crowds and school holidays, and can plan around your own holidays.

## Next journeys (`/journeys`) · Live
- **How:** the regions left to explore, with every stop explained; becomes the entry point to the planner.

## Later
- Live trip sharing (a link that follows the trip), trip reels, printed books, and the watch: check in at a stop and see friends nearby.
