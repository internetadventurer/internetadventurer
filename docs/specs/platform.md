<img src="../assets/banner-spec-platform.svg" alt="Platform: What it does, for whom, and how we know it works." width="100%" />

**Promise:** *Your history is safe here, yours to take anywhere, and it keeps working when things break.*
**For:** every member, and the administrator who runs it.
**Success:** zero data loss; exports downloaded; the site stays up during outages of Foursquare, the database or maps.
**Cost:** about $47 a month today on Vercel, Neon and R2, plus about $0.09 for the Hetzner cold standby (see Costs below).

## Sign-in and accounts
- Our own accounts: email and password, or a one-time email link. Import sources (check-in apps, Strava, photo
  libraries) connect from Account › Connections once signed in; none of them is a way in.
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
  map tiles (OpenFreeMap / Protomaps / Mapbox; the tiles setting picks from the planet files in the bucket).
- **Content** (Admin › Content): everything the admin used to see only as a file path is edited in place. Site pages
  (Privacy, Terms, the Open pages) and email templates in Markdown with a live preview (pages sanitised as they will show;
  emails with sample values); `llms.txt`, `humans.txt` and extra `robots.txt` rules; the logo, social preview image and
  icons (uploaded, checked for format and size); the rankings, mappings and curated collections data files (JSON,
  checked for the shape their loader reads). Each item shows whether the site uses the repository's default or an
  override, and who last changed it, when and why. Every save is a version with a required reason: compare any two,
  restore any one, or reset to the default (the repository file, which always stays the fallback). Admin › Data and
  Search engines link straight to the matching item.

## Costs
- **Hosting:** Vercel is the primary, Hetzner Cloud the cold standby (code, no servers, about an hour to stand up), and GKE a third
  option. All three use the same R2 buckets. Admin › Costs › Hosting designs shows the full comparison:

  | Design | Role | Today | 10× today |
  |---|---|---:|---:|
  | Vercel + Neon + R2 | primary | $47.31 | $346.78 |
  | Hetzner, cold | standby | $0.09 | $0.09 |
  | Hetzner, 3 × CPX22 | after a failover | $84.22 | $85.03 |
  | Hetzner, 3 × CX23 | when orderable | $35.50 | $36.31 |
  | GKE Standard, zonal | option | $124.24 | $125.05 |

  List prices from November 2026. Vercel passes Hetzner somewhere below 10× today's traffic; the cost guard and the low-cost modes
  are what keep Vercel cheap until then. The reasons and the failover steps are in the operations repository's
  [hosting guide](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/hosting.md).
- **Running costs:** a built-in meter and automatic cost modes keep the bill under the budget (Admin › Costs). Storage is priced by
  folder and bucket in Admin › Backups › Storage. Daily and weekly backups stay in Standard in the primary bucket; only monthly and
  yearly ones go to the backup bucket in Infrequent Access, whose 30-day minimum would otherwise make short-lived backups dearer.
- **Signed-out visitors** cost almost nothing: static prerendered pages, CDN-cached data, and the session check answered at the edge.
- The [operations guide](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/operations.md) has the forecast to a million members.
