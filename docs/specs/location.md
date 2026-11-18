# Location platform

**Promise:** *Every place you've ever been, from every source, in one timeline you own, matched to real places.*
**For:** anyone with location history anywhere: Foursquare and Swarm, Google Timeline, Arc, GPS trackers, photo libraries.
**Why it matters:** history scattered across apps is lost when an app changes course. One owned, exportable timeline is the foundation of every other feature.
**Success:** members importing a second source; share of stays resolved to a place; exports downloaded; members who come back after an import.
**Cost:** raw points live in PostGIS on the member's own rows; resolving runs as batch jobs (or on the Mac ops app); storage grows with points, so retention and downsampling are settings.

Status: **Live** today · **Next** in the coming phases · **Later** after the apps.

## Imports · Live (Foursquare, files, Google saved lists, Strava) · Next (photo EXIF)
- **Files, live:** Google Takeout `Records.json`, the phone's `Timeline.json`, Google's monthly Semantic Location
  History, GPX, KML, GeoJSON, CSV and Arc (Account › Import location files). The file is read in the browser (a worker),
  previewed, then sent in numbered batches of 5,000: a repeated batch is skipped and choosing the same file again
  resumes. Points are stored as `import:<id>`; removing an import hides its points at once and the nightly compaction
  rewrites its months without them (`web/src/lib/importers.ts`, `server/features/imports.ts`).
- **Google saved lists, built:** Account › Google saved lists takes Takeout's `Saved Places.json` (starred places, both
  of its shapes) and the saved-list CSVs (several files at once), read in the browser with a preview per list. Each
  becomes one of your lists (kind `google`, next to your Foursquare lists) in parts; importing the same list again
  replaces it, and removing it removes its places. Places get ids `g:<hash>` (from the link's cid or feature id, else
  name and position), a country and region from their position, and coordinates from the Maps link when a CSV row has
  any; a place without coordinates stays on its list, off maps. Nothing calls Google (`web/src/lib/saved-lists.ts`,
  `server/features/saved-lists.ts`).
- **Strava, built:** shown only when `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET` are set. A member links Strava
  (Better Auth link-social, sign-up off; the authorize, token and API addresses and the activities per sync are Admin
  settings); each linked account is one import, and a sync reads activities oldest first and each one's GPS stream
  (latlng, time, altitude, speed) into numbered batches, skipping activities without GPS, resuming after the last one
  read and stopping politely at Strava's rate limit. It syncs on return from Strava's consent screen and from the Sync
  button. Unlinking removes the connection and purges the import (`server/features/strava.ts`).

### Plan
- **Sources:** Foursquare and Swarm (live, through the member's own sign-in, refreshed on demand or monthly), Google Timeline (on-device export and Takeout), Google saved lists, Arc JSON, GPX from any tracker, KML, GeoJSON, CSV, Strava, photo EXIF, and later our own apps.
- **How:** drop a file or connect a source; a preview shows what will come in; duplicates across sources merge; nothing is lost from the raw file.
- **Provenance:** every visit records its source, the import or device, when it happened (with its local offset) and when we received it.
- **Edge cases:** huge exports (streamed, resumable); time zones on old points; the same day in two sources (merged, both sources kept).

## Your location map · Built
- **How:** `/location` (Map & places) shows your points with layers: points, routes (a line per day, or per trip from
  Trips), heatmap, fog of war (every ~1 km cell you've ever been in), and your areas; a flat map or a globe; any day
  replayed with a clock (UTC days); and the countries, regions and cities your points passed through, by days there.
  Privacy zones are applied inside the DuckDB query before anything is aggregated, so no point, cell, heat or count
  shows what's inside one (`web/src/routes/LocationMap.tsx`; `cells` and `places` in `server/routes/points-history.ts`).
- **Countries and cities from points:** cells are placed offline: the country and region of the nearest GeoNames town
  within 450 km (nothing at sea), the city from your own check-in and saved places within 2 km, else the nearest major
  city within 25 km (`server/geo/where.ts`, `server/features/where-visited.ts`). Approximate at borders.
- **Areas:** a named circle (50 m to 20 km) with its visit count and time spent, counted from your visits; distinct
  from privacy zones, which hide (`server/features/location-areas.ts`).

## Two layers: points and places · Next
- **Points:** raw positions, stays and movements, private, with privacy zones that hide history near chosen places (home, work).
- **Places:** each stay matched to our open place index with a confidence and a one-line reason; the member can correct a match and the correction wins.
- **Parity with Dawarich:** live tracking from open trackers (OwnTracks, Overland, GPSLogger, Traccar, Home Assistant), points, routes, heatmap, fog of war, globe, replay, places, visits and areas, trips with photos along the route, countries and cities visited, distance, stats, family sharing by consent, JSON and GPX export, an API.
- **Storage (decided):** points arrive in a small Postgres staging table (fast writes, the last few days); a scheduled job compacts each member's points into one zstd Parquet file per month on R2 (`points/<member>/<yyyy-mm>.parquet`). History is queried with DuckDB in its own function: it pulls just the months a query needs from R2 into the function's temp folder and reads them locally, so no runtime extensions are downloaded. Like a notebook that's copied into bound volumes each month: today's page stays loose, old months are shelved and opened only when asked.
- **Deleting:** removing a member deletes their staging rows and every Parquet file under their prefix; backups age out within 30 days as today.

## Photos and videos · Live (Immich, PhotoPrism) · Built (uploads, Google Photos via Takeout, memories, search, duplicates)
- **Linked:** Account › Photo libraries takes an Immich or PhotoPrism address and API key (checked before it's kept,
  sealed at rest, never shown again; only public internet addresses are called). A sync reads each item's time and
  location in time-boxed pages that resume: locations become points (source `import:ph_<id>`, so unlinking reuses the
  import purge), items appear on the Timeline and open in the member's library, and Immich thumbnails (≤300 KB) are
  kept on R2 under `photos/<member>/`, deleted with the account (`server/features/photos.ts`).
- **Uploads and Google Photos:** photos (or a Google Takeout folder, whose `.json` sidecars keep each photo's time and
  place) are read in the browser (`web/src/lib/photo-upload.worker.ts`, EXIF via exifr): only the time, GPS, a SHA-256
  of the file as its id, and a WebP thumbnail of at most 100 KB are sent; originals never leave the device. Google's
  Photos APIs no longer share locations, so Takeout is the route that keeps places.
- **Duplicates:** the same moment (within 2 s) and place (about 50 m) in two libraries or uploads is one photo; the later
  copy points at the first and lists show the first.
- **Memories and search:** "a year ago today", "you've been here before" (Timeline), your own photos on place pages
  (only you see them), and search by what's in a photo through linked Immich libraries (Immich runs the image model).

### Plan
- **Where media lives (decided):** linked, not copied. A member connects Immich, PhotoPrism, Google Photos or uploads files; we read each item's time and GPS into points and keep only small thumbnails on R2. Originals stay where they are.
- **What we take from Immich and PhotoPrism:** photos as location evidence (filling timeline gaps, a trip's cover), memories ("on this day", "a year ago here"), photos on the map and inside places, search by what's in a photo, and duplicate detection.
- **Faces (decided):** later, and only on-device in the Mac and mobile apps, opt-in, never on our servers.

## Visits · Live
- **How:** stays of at least 10 minutes within about 100 m are found in your points (nightly for the last two days, or
  "Find visits this month" on the Timeline) and matched: a check-in during the stay (95%), one of your places nearby
  (60–75%), a notable place from the place reference (30–45%), or nothing known (10%, "name it to remember it"). Each
  carries a one-line reason. Your corrections and visits you add by hand are never replaced
  (`server/features/visits.ts`).

## Timeline · Live
- **How:** `/timeline` shows each month with check-ins and visits per day; a day lists its visits with how sure we are
  and why, to fix or add by hand, and links to the full day replay (`/day`).
- **Ask your history:** exact answers from your own records, with the records behind them: when you were last or first
  somewhere, how many days, where you were on a date, countries or cities in a year, totals, and every kind of place
  (`server/features/ask.ts`). Questions it doesn't understand get examples, never a guess.

## Timeline · Plan
- **How:** a calendar by day, week and month, search, any day replayed in local time, and fix or add a visit by hand.

## Trust · Built (review requests: Next)
- **How:** imports and visits are trusted by default, so the data has authority. Only blatant abuse is held out of community counts, never deleted: impossible travel (farther than any flight in the time between) and mass check-ins at one moment. Late offline batches keep their own times and pass when the travel between them is possible. A member sees any flag and why, and can ask for a review. No manual verification.
- **Built:** points needing more than 1,200 km/h from the point before are flagged at ingest (as before) and counted per
  source and day in `held_out`. Check-ins are checked each time community stats are published: five or more less than
  a minute apart from each other are a mass check-in; a check-in impossibly far from both its neighbours, while they
  are possible from each other, is impossible travel (one odd check-in at either end of a gap is let through). Published
  stats, countries, cities, collections, stickers, seasons and community favourites are computed with held check-ins
  left out (a temporary `checkins` view for that transaction), while your own pages keep everything. Account › Held out
  of community counts lists each record and why (`server/features/trust.ts`). Trip counts on public profiles still come
  from the Trips snapshot (owned by the Plan stream). Asking for a review is not built yet.

## Export and delete · Live
- **How:** everything as JSON, CSV, KML, GPX and a PDF of your life on the map; account deletion removes every row and leaves every backup within 30 days.
