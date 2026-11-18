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
  - Not yet: seasons (when the community goes) wait for the seasons work in [Trips](trips.md); trails and protected areas still come from Wonders and the Protected Planet link.

## Wonders and collections (`/wonders`) · Live
- **How:** US national and state parks, UNESCO World Heritage, national parks worldwide, wonders of the world, and top gardens, art museums and monuments, by country and state.
- **Next:** UNESCO in full (cultural, natural, mixed, in danger, the Tentative List, Biosphere Reserves, Global Geoparks), the world's park systems from the research in docs, trails and scenic routes, each with its own landing page. Ids and facts come from Wikidata, OpenStreetMap and national open datasets; UNESCO, Protected Planet and other restricted sources are linked, not copied.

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
