# Location platform

**Promise:** *Every place you've ever been, from every source, in one timeline you own, matched to real places.*
**For:** anyone with location history anywhere: Foursquare and Swarm, Google Timeline, Arc, GPS trackers, photo libraries.
**Why it matters:** history scattered across apps is lost when an app changes course. One owned, exportable timeline is the foundation of every other feature.
**Success:** members importing a second source; share of stays resolved to a place; exports downloaded; members who come back after an import.
**Cost:** raw points live in PostGIS on the member's own rows; resolving runs as batch jobs (or on the Mac ops app); storage grows with points, so retention and downsampling are settings.

Status: **Live** today · **Next** in the coming phases · **Later** after the apps.

## Imports · Live (Foursquare) · Next (everything else)
- **Sources:** Foursquare and Swarm (live, through the member's own sign-in, refreshed on demand or monthly), Google Timeline (on-device export and Takeout), Google saved lists, Arc JSON, GPX from any tracker, KML, GeoJSON, CSV, Strava, photo EXIF, and later our own apps.
- **How:** drop a file or connect a source; a preview shows what will come in; duplicates across sources merge; nothing is lost from the raw file.
- **Provenance:** every visit records its source, the import or device, when it happened (with its local offset) and when we received it.
- **Edge cases:** huge exports (streamed, resumable); time zones on old points; the same day in two sources (merged, both sources kept).

## Two layers: points and places · Next
- **Points:** raw positions, stays and movements, private, with privacy zones that hide history near chosen places (home, work).
- **Places:** each stay matched to our open place index with a confidence and a one-line reason; the member can correct a match and the correction wins.
- **Parity with Dawarich:** live tracking from open trackers (OwnTracks, Overland, GPSLogger, Traccar, Home Assistant), points, routes, heatmap, fog of war, globe, replay, places, visits and areas, trips with photos along the route, countries and cities visited, distance, stats, family sharing by consent, JSON and GPX export, an API.

## Timeline · Live (checkins) · Next (every source)
- **How:** a calendar by day, week and month, search, any day replayed in local time, and fix or add a visit by hand.

## Trust · Next
- **How:** imports and visits are trusted by default, so the data has authority. Only blatant abuse is held out of community counts, never deleted: impossible travel (farther than any flight in the time between) and mass check-ins at one moment. Late offline batches keep their own times and pass when the travel between them is possible. A member sees any flag and why, and can ask for a review. No manual verification.

## Export and delete · Live
- **How:** everything as JSON, CSV, KML, GPX and a PDF of your life on the map; account deletion removes every row and leaves every backup within 30 days.
