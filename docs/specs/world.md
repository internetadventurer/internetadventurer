# The world: place pages from globe to street

**Promise:** *Every country, region, city, neighbourhood, street and wonder on one page each, with everything worth knowing, every source credited and every guide one click away.*
**For:** members comparing their history with the world; anyone planning where to go.
**Why it matters:** a place page is the index of everything good about a place. We keep facts we may keep, link to the rest, and add what only our community knows.
**Success:** place pages visited from search; links out clicked; places added to plans from a page.
**Cost:** built from our open place index and cached; no paid place details.

Status: **Live** today · **Built** on the Discover stream, ready to ship · **Next** in the coming phases.

## Global and local views · Built
- **Levels:** world, continent, country, region, city, neighbourhood, street, place.
- **On each page:** a map; its parks, protected areas, trails, landmarks and awards; every best-of list that covers it (open facts kept, links for the rest); community bests and seasons; your progress when signed in; a Sources panel crediting each fact.
- **Never stored:** hours, photos from providers, reviews, or full copies of editorial guides.
- **Built:**
  - `/places/world` adds the global view: every continent (countries, people, explorers), the leaders by property (only where at least five countries have data, as with fun facts), and links to best-of lists, famous streets and This weekend.
  - `/places/world/<continent>`: its countries, leaders, biggest cities, explorers and their favourites, and the lists.
  - Every place page adds a map (the outline where an open boundary may be kept, pins for what's in it, green where you've been), its places grouped as parks and nature, landmarks, museums and culture, Michelin-starred and getting around, awards from open records, every list that covers it (links), the community's favourites, and your progress when signed in.
  - Code: `server/features/discover.ts` (`localView`, `globalView`, `continentView`, `progress`), `server/routes/discover.ts`, `web/src/components/PlaceLocal.tsx`, `web/src/components/PlaceMap.tsx`, `web/src/routes/Discover.tsx`.
  - Community figures come only from members' published favourites and show only when at least 2 explorers stand behind them.
  - Every place page also lists its own designations (World Heritage with category and criteria, a park in its system, a route with its length) and the heritage, parks and trails in the country or within a radius of the place (150 km for a region, 40 km for a city, 25 km for a place, 5–8 km for a neighbourhood or street): `server/features/world.ts` `forPlace`, `web/src/components/PlaceWorld.tsx`.
  - Not yet: seasons (when the community goes) on neighbourhood and place pages.

## Wonders and collections (`/wonders`) · Live
- **How:** US national and state parks, UNESCO World Heritage, national parks worldwide, wonders of the world, and top gardens, art museums and monuments, by country and state.

## UNESCO in full, park systems, trails and scenic routes · Built
- **Where:** `/places/heritage`, `/places/heritage/<category>`, `/places/parks`, `/places/parks/system/<system>`, `/places/parks/country/<cc>`, `/places/trails` (public; your progress when signed in). Code: `server/features/world.ts`, `server/routes/world.ts`, `web/src/routes/World.tsx`, `web/src/components/PlaceWorld.tsx`; the index table `designations`.
- **UNESCO in full:** World Heritage by category (cultural, natural, mixed: read from each site's selection criteria, i–vi cultural and vii–x natural), the sites in danger, the Tentative List, Biosphere Reserves and Global Geoparks, each a landing page with its countries, a map and your progress.
  - From Wikidata's heritage designation (P1435, current statements only), with the World Heritage id (P757). A serial site's parts share the id and become one site with many points.
  - Wikidata rarely states Biosphere Reserves and Geoparks as a designation, so a reserve is also found by its UNESCO page
    (P2520), and a geopark by being one (P31) or by its Global Geoparks Network id (P2467); dissolved (P576) or ended ones
    are left out. That finds about 779 of UNESCO's 797 reserves and 186 of its 241 geoparks (December 2026); the rest
    are missing from Wikidata, and the fix is to add them there (CC0). A site without coordinates is listed, not mapped.
  - Designations that ended are kept apart, as an archive (`designation_history`, `/api/v1/public/world/former` and each
    place's `former`): a designation statement with an end time (P582) and its end cause (P1534), or a reserve or geopark
    that was dissolved (P576). A heritage site's own "dissolved" is ignored: Persepolis ended in 330 BC, its inscription
    did not. Many ended statements are boundary changes, so each row says whether the place holds the designation again.
  - A load whose definition changes runs at once, not at its next month (a fingerprint of the definition is kept).
  - UNESCO is linked only: each site's page on whc.unesco.org, a country's Tentative List, and UNESCO's own lists for Biosphere Reserves and Geoparks. Nothing is copied.
  - Counts per country (cultural, natural, mixed, in danger, Tentative List, Biosphere Reserves, Geoparks, long-distance trails) are claims that feed fun facts and the leaders on `/places/heritage`; "the most sites in danger" is never stated.
- **Park systems:** national parks (Q46169 and every subclass, which is how Wikidata models a country's own system) and equivalent systems named in the `park_class` mapping (state, provincial and natural parks, national forests…, with articles in at least 2 Wikipedias), by country. A park in several classes counts once, in its country's own class first. Systems are named by the `park_system` mapping, else from the class. Each park links to Protected Planet by its WDPA id; each country to its Protected Planet page.
- **Trails and scenic routes:** long-distance trails, pilgrimage routes and scenic routes and byways (classes in the `trail_class` mapping), with length (Wikidata P2043), start and end (P1427, P1444) and countries.
  - OpenStreetMap route geometry is ODbL (share-alike) and is never stored. We keep the relation id (P402) to link to OpenStreetMap and Waymarked Trails, and, where Wikidata has no length, the relation's distance tag read through Overpass (tags only).
  - Your progress on a route is a check-in near its start, its end or its marked point.
- **Every designated place has a page** (`/place/<name>-<id>`), with its designation, facts and links; places another loader already made keep their place in the hierarchy.
- **Classes by label:** each designation item and class is found by its English label (the `designation`, `park_class` and `trail_class` mappings), preferring classes, then the most Wikipedias, so a merged item is found again; labels that find nothing are reported by the refresh.
- **Refresh:** a part of the place-reference tick. Classes weekly; each UNESCO designation and the trails monthly; park systems 15 countries a query, monthly each, resuming where the last tick stopped; trail lengths 50 relations a day; counts after any change. A failing step reports its error and waits 3 hours.

## Best-of lists · Live (scores) · Built (lists and links)
- **How:** Michelin stars as facts from Wikidata and OpenStreetMap with links to the guide; The Infatuation and Zagat, the Times and Eater as links out on places members or editors cite; members' own saved lists imported as theirs; award lists from open award records.
- **Built** (`/places/lists`, `server/features/discover.ts` `bestOfLists`):
  - **Rankings** keep rank, year and citation only (`server/data/rankings.json`). An entry can name a neighbourhood by its city, as with Time Out's coolest neighbourhoods 2025; it attaches only once that neighbourhood is loaded.
  - **Guides** (`server/data/lists.json`) are links only: MICHELIN Guide, The World's 50 Best, Time Out, UNESCO, Lonely Planet, Atlas Obscura, Zagat, and The Infatuation, Eater and The New York Times for the cities they cover. Nothing from a list is copied.
  - **Michelin stars** come from Wikidata's award records (P166 Michelin star, with the number of stars and the year where the record gives them; never guessed), with a link to the guide. OpenStreetMap has no reliable Michelin tag, so OpenStreetMap stars are not read.
  - **Awards** come from open award records (Wikidata P166, with the year), for cities and everything in them.

## Countries · Built
- **How:** facts from the final CIA World Factbook archive (public domain, dated February 2026) and World Bank indicators (CC BY 4.0) for quality of life, infrastructure, internet, health, environment and safety, each figure with its year and source.
- **Built:**
  - The place reference already had population, GDP, life expectancy, HDI, internet users, visitors, urban share, forest and density, and the Factbook's geography and people.
  - Added World Bank indicators: access to electricity, safe drinking water, home broadband, mobile subscriptions, doctors, hospital beds, infant mortality, renewable energy, PM2.5 and the homicide rate.
  - Added from the Factbook: airports, railways, roads, the internet domain and environmental issues. The frozen edition is read once more when we read more fields (`FACTBOOK_FIELDS`).
  - Country pages show them under "Life in …" by theme, each with its year and source. Fun facts cover doctors, hospital beds, broadband and renewable energy, but never crime.

## Neighbourhoods and streets · Built
- **How:** boundaries from Who's On First and OpenStreetMap; compare two neighbourhoods side by side (what's there, parks, landmarks, transit, community visits, your coverage); the best neighbourhoods named by lists and by the community; famous streets, promenades and squares as a collection with progress.
- **Loading** (`server/features/reference.ts` `loadLocal`):
  - Every city's neighbourhoods and districts (at least 3 Wikipedia articles), and its streets, avenues, boulevards and squares (at least 5), come from Wikidata. That covers the city itself and one division down, so a street in a borough counts.
  - Each is typed through the `place_type` mapping and carries length, population, area, what it's named after, heritage status, its founding date and its Who's On First id.
- **Boundaries:** Who's On First only, and only when the geometry's own source allows keeping it (the `wof_geom_licence` mapping: Quattroshapes, Zetashapes, Mesoshapes, GeoNames, Natural Earth and Mapzen's own are kept).
  - OpenStreetMap geometry (ODbL, share-alike) is not stored, and neither are Overture's divisions (ODbL, because they include OpenStreetMap). Those places are measured by distance from their centre instead, and the page says so.
  - Outlines are simplified and kept 180 days in `place_shapes`, with their licence.
- **Pages:** neighbourhoods and streets have pages with claims, fun facts (most populous and largest neighbourhood, longest street, against at least 5 peers in the same city), what's inside or on it, the community's favourites and links out.
- **Best neighbourhoods** of a city are ranked by ranking facts (Time Out), the community's favourites inside them and how much is written about them, each with why. **Famous streets** are ranked by notability and heritage.
- **Compare** two neighbourhoods (or streets, or cities) at `/places/compare` (facts, parks, landmarks, culture, transit, famous streets, the community, lists). Each page shows your own coverage.
- **The collection:** `/places/streets`, with your progress (a check-in within 200 m).

## Links out · Live
- **How:** Google Maps and Earth (no key, nothing copied), OpenStreetMap, Wikipedia, Wikivoyage, official sites, UNESCO and the publishers of every list.
