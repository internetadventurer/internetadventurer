<img src="../assets/banner-spec-platform.svg" alt="Platform: What it does, for whom, and how we know it works." width="100%" />

**Promise:** *Your history is safe here, yours to take anywhere, and it keeps working when things break.*
**For:** every member, and the administrator who runs it.
**Success:** zero data loss; exports downloaded; the site stays up during outages of Foursquare, the database or maps.

## Sign-in and accounts
- Sign in with Foursquare (OAuth); magic-link email sign-in for when Foursquare is down or for direct links.
- Beta approval by the administrator; banned and pending states explained on every page.
- Delete your account anytime: removed immediately from the live site, from backups within 30 days.

## Sync
- Background, resumable steps on a queue; real-time push for new checkins; refreshes every 20 hours.
- Rate limits respected per member, with a visible "resumes at" time.

## Search (⌘K)
- One overlay over pages, your places (by name, neighborhood, alias, landmark kind), explorers, your lists and
  landmarks; typo-tolerant; keyboard-first; animated in and out.

## Navigation
- Five hubs (Home, Map & places, Story & stats, Play, Community); on phones, a bottom tab bar and page chips; hub pages
  explain what needs an account instead of walling it off.

## Exports and archive
- CSV, JSON, GeoJSON and KML exports per view; a ZIP of your photos; a full archive; a PDF overview of your life on
  Foursquare; save to Google Drive.
- The full archive is a complete copy of your own Foursquare data, each item as Foursquare sent it: profile
  (`foursquare_profile.json`), checkins, venues, lists, tips, friends, mayorships, photo library, trips, companions and
  stickers.
- Offline copy on your device (service worker), cleared on sign-out or when another account signs in.

## Privacy and security
- Row-level security on every member table; explorer pages show totals only (public by default, one switch to private).
- Rate limits, auto-blocks and an Admin security log; origin checks on writes; signed webhooks.

## Resilience
- Deploy-time snapshots and prerendered public pages; 503 with Retry-After when the database is away;
  `<Safe>` section boundaries; automatic map fallback; archived photos.

## Administration
- Members (approve, ban, retry sync), operations, security, backups (schedule, run, pause, resume, stop, restore,
  retention), costs and modes (budget, automatic low-cost/minimal), storage & budget (inventory, savings, clean-up),
  map tiles (OpenFreeMap / Protomaps / Mapbox).

## Costs
- A built-in meter and automatic cost modes keep the bill under the budget; see the [operations guide](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/operations.md).
