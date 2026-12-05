# Operations guide

How Internet Adventurer runs in production, what it costs, what it depends on, and what to do when something breaks.
Read [Architecture](../../docs/architecture.md) first for how the pieces fit together; the infrastructure itself is code in `ops/infra/`.

> **The short version.** One Vercel project serves the site and the API. One Neon Postgres database holds everything
> live. Two Cloudflare R2 buckets, each with its own key: `internetadventurer` (media/, cache/, tiles/) and `internetadventurer-backup` (long-term backups/, Infrequent Access). A 30-minute cron drives all
> background work. Admin › Costs & modes watches the bill and steps the site down on its own if the bill climbs.

---

## 1. The moving parts

| Piece | Service | What it does | If it's down |
|---|---|---|---|
| Web app + API | Vercel (Functions, Fluid compute) | Serves the SolidJS app, the Hono API, prerendered public pages and JSON snapshots | Public pages still load from Vercel's CDN cache and the deploy-time snapshot |
| Background work | Vercel Cron (every 30 min) + Vercel Queues | Sync steps, backups, research, clean-up, cost meter | Work waits; nothing is lost (state lives in Postgres) |
| Database | Neon Postgres (row-level security) | All member data, settings, caches | API answers 503 with Retry-After; public pages fall back to snapshots |
| Object storage | Cloudflare R2 | Backups, media library, master roll-ups, Protomaps planet | Backups pause; photos fall back to Foursquare's CDN |
| Sign-in + data | Foursquare (OAuth, Places API, real-time push) | The source of every member's history | Sync pauses; magic-link sign-in lets members reach their copy |
| Email | Resend | Magic links, notices | Foursquare sign-in still works |
| Map tiles | OpenFreeMap (default), Protomaps on R2, or Mapbox | The base map under every map | Maps fall back to OpenFreeMap automatically |
| Open places data | Overture Maps, Foursquare Open Source Places, OSM Nominatim | Neighborhoods, landmarks, aliases for photos and search | Labels and search-by-neighborhood stop updating; nothing breaks |
| Paid extras | Firecrawl, Google Places | Weekly landmark research, exact Google Maps links | Paused automatically in low-cost and minimal modes |

## 2. Data dependencies, one by one

Each outside source, what we take, how often, the licence, and what happens without it.

- **Foursquare / Swarm API** (`server/sync`): checkins, venues, lists, photos, tips, friends. Synced on
  sign-up, then kept current by Foursquare's real-time push plus a refresh every 20 hours (72 in low-cost mode, a week in
  minimal). Rate-limited per member; the sync pauses itself and resumes when the window opens. Without it: no new data,
  but every page keeps working from what's stored, and members can still export everything.
- **Foursquare Open Source Places** (Apache 2.0, Hugging Face): matched on the venue id, monthly, by
  `ops/jobs/places/enrich.py`. Adds locality, categories, website, closed date.
- **Overture Maps places** (CDLA-Permissive 2.0 / ODbL by source): matched within 150 m and by name similarity,
  monthly. Adds aliases, categories and the landmark kind.
- **OSM Nominatim** (ODbL; usage policy: at most 1 request a second, identified, no heavy bulk): reverse geocoding of every
  venue once, then only new venues. A first pass over 20,000 venues takes about 6 hours, spread over runs.
  We send only a venue's coordinates, never who visited it.
- **Map tiles**: OpenFreeMap (free, hosted, OSM data); Protomaps daily planet build (ODbL), copied to R2 monthly;
  Mapbox vector styles (commercial, per-tile billing; the administrator picks Light, Streets, Outdoors, Dark or
  Satellite streets). Attribution is shown on every map.
- **Mapbox Geocoding** (optional, needs `MAPBOX_SECRET_TOKEN`): ⌘K search shows "Anywhere in the world" from the
  *temporary* API (100,000 a month free, then $0.75 per 1,000). Mapbox's terms say temporary results may not be stored
  or cached, so those responses are sent `no-store` and never kept, even in the browser's search cache. Signed-in
  members only, and off in low-cost and minimal cost modes. Separately, `enrich.py --only mapbox` uses *permanent*
  geocoding ($5 per 1,000, no free tier, results may be stored) for venues the free sources left without a
  neighborhood, capped by `--max-usd` (default $5). It never runs by default.
- **Wikidata / Wikimedia Commons** (CC0 / CC BY-SA): landmark collections and their pictures. Queried by the server
  with a descriptive User-Agent; never through a proxy (Wikimedia blocks those).
- **Natural Earth, NPS, UNESCO lists**: boundaries and curated collections, bundled at build time.

## 3. Cost management: forecast, threshold and low-cost mode

Like a thermostat with a fuse box behind it. Spend is "real bills + our meters": Vercel's billed charges (billing API,
refreshed every 30 minutes) or our own estimate of Vercel usage, whichever is larger, plus the metered providers
(Resend, Firecrawl, Mapbox, Foursquare Places) and each provider's fixed plan, which you keep current in Admin › Costs
(defaults: Vercel Pro $20, Neon $5, Cloudflare R2 $2, the domain $1). The meter flushes every 30 seconds into
`usage_daily` and, by the hour, `usage_hourly` (kept two weeks). Admin › Costs (and `ia costs`) shows each provider's
plan, usage and total so far, its month-end estimate and its monthly run rate, plus the forecast: month end, next
month, the next 12 months and "if traffic doubled".

| Mode | When (automatic) | What changes | What still works |
|---|---|---|---|
| Normal | none of the below | Everything on | Everything |
| Low cost | spend past the **billing threshold** (default $35), or the month-end **forecast** past the budget, or a **traffic spike**; or switched on by hand (Admin › Costs › "Switch to low cost now", or `ia costs mode low`) | Caches 12× longer; syncs every 3 days; paid extras (Firecrawl, Google Places, Mapbox, paid Foursquare, new photo lookups) paused; slower game polling | All pages, sign-in, sync, exports, games |
| Minimal | spend reaches the **budget** (default $50) | Caches 60× longer; weekly syncs; no new live race rooms; public pages read the deploy-time snapshot first | Signing in, your own data, exports, offline copies |
| Hard stop | Vercel's spend limit | Vercel pauses the project | Nothing; set it as the last line of defence |

**Spikes never get to spend the budget unchecked.** Three layers, fastest first: (1) a burst of
`IA_BURST_PER_MINUTE` requests (default 3,000) in a minute on any one server trips low cost on that server at once,
with no database round trip, and records a 6-hour hold every server reads within 30 seconds; (2) every 30 seconds each
server compares the last hour's requests with the trailing week's hourly average and trips low cost at the spike
multiplier (default 5×, with at least 2,000 an hour and a day of history), held 6 hours (clear it in Admin › Costs or
`ia costs clear-spike`); (3) the forecast and the threshold catch slower climbs. The edge firewall and per-route rate
limits stop abusive callers before they cost anything; Vercel's spend limit is the backstop.

**Scenarios.**
1. *A launch day spike* (10,000 sign-ups in a day): first syncs are the expensive part (≈2,500 invocations and
   90 CPU-seconds each). The spike guard trips low cost within minutes, slowing refreshes so first syncs get the capacity.
2. *A runaway bot*: rate limits and auto-blocks stop it at the edge; the meter shows requests climbing without
   sign-ups; the burst guard puts the site in low cost within a minute, minimal caps it at the budget, until you block
   it in Admin › Security.
3. *A quiet month*: everything stays normal; the weekly clean-up keeps the database lean.
4. *Over budget on the 20th*: minimal mode until the 1st; raise the budget in Admin to lift it, or wait.

Set Vercel's own spend limit (Settings › Billing › Spend Management) a little above the in-app budget: the app degrades
first, Vercel stops it only if that wasn't enough.

### Hosting designs

Where the site runs is the biggest fixed cost. Vercel with Neon and R2 is about **$47 a month today**; the Hetzner cold standby adds
about $0.09 (an image snapshot and a quarterly drill); running on Hetzner instead would be about $84 (3 × CPX22) or $36 (3 × CX23, when
orderable); GKE about $124. At ten times today's traffic Vercel passes Hetzner. The model is `ops/docs/models/hosting.py`; the comparison,
the reasons and the failover steps are in [hosting.md](hosting.md); Admin › Costs › Hosting designs shows the same numbers.

## 4. Yearly forecast

From `ops/docs/models/forecast.py` (re-run it when prices or usage change). Usage per monthly active member: 400 function calls,
10 CPU-seconds, 15 MB of database, one email; each new member's first sync costs ≈2,500 calls. A launch spike is
one month of sign-ups; a quarter of them stay. Backups follow the retention below.

| Members (monthly active) | Launch spike | Hobby (today) | Pro + Neon Launch | Pro + Neon Scale | Per member / year | Break-even fee if 5% pay |
|---|---|---|---|---|---|---|
| 100 | none | $0 (fits) | $332 | $745 | $3.32 | $66.49 |
| 1,000 | none | $0 (fits) | $416 | $896 | $0.42 | $8.32 |
| 1,000 | +10,000 | over limits | $557 | $1,085 | $0.16 | $3.18 |
| 1,000 | +100,000 | over limits | $2,075 | $2,899 | $0.08 | $1.60 |
| 10,000 | none | over limits | $1,575 | $2,651 | $0.16 | $3.15 |
| 10,000 | +10,000 | over limits | $1,727 | $2,843 | $0.14 | $2.76 |
| 10,000 | +100,000 | over limits | $3,308 | $4,675 | $0.09 | $1.89 |
| 100,000 | none | over limits | $17,883 | $23,218 | $0.18 | $3.58 |
| 100,000 | +100,000 | over limits | $19,685 | $25,337 | $0.16 | $3.15 |
| 1,000,000 | none | over limits | $198,168 | $249,230 | $0.20 | $3.96 |

**Reading it.**
- *Today (Hobby)* is free up to roughly a thousand active members. Hobby is for non-commercial use and stops at its
  limits (1M invocations, 4 CPU-hours, 100 GB transfer a month); a launch spike needs Pro.
- *Pro + Neon Launch* is the right default to about 100,000 members: Neon scales to zero at night.
  At 10,000 members with a 100,000 sign-up spike the year costs about $3,300: Neon $1,955, Vercel $841,
  email $316, R2 $196.
- *Pro + Neon Scale* adds always-on compute and longer history retention; worth it past ~100,000 members or when
  point-in-time recovery beyond Launch's window matters.
- *Database storage* is the cost that grows with members; compute grows with activity.
- **Break-even fee.** The app costs about $0.20 per member per year at scale. If everyone paid, a $1 a year
  "supporter" fee would more than cover it; if 5% of members chose to support it, about **$5 a year** each would
  break even at 1,000 members and up. Below ~1,000 members the fixed costs dominate, so it stays free and
  the owner covers the ~$30 a month.

### Map tiles

| Provider | Yearly cost at 10k / 100k / 1M members | Notes |
|---|---|---|
| OpenFreeMap (default) | $0 / $0 / $0 | Free, hosted, no key; a third party we depend on |
| Protomaps on R2 | ≈$22 / ≈$22 / ≈$22 | 120 GB planet × $0.015/GB-month, $0 egress from R2; served by the site itself (below); refreshed monthly in Vercel Sandbox |
| Mapbox vector | ≈$8,400 / ≈$89,400 / ≈$899,400 | 200,000 vector tiles a month free, then ≈$0.25 per 1,000; ~15 vector tiles per map view, ~20 map views per member a month (estimates). Only for small audiences |

Protomaps setup: the app serves the tiles itself at `internetadventurer.com/tiles/planet.pmtiles`, streaming byte ranges
from the primary bucket's `tiles/` folder, so nothing is public, no CORS rule or public domain is needed, the
Content-Security-Policy gains no host and DNS doesn't change. Run the tiles job once (Admin › Data › Refresh tiles now, or `bash ops/jobs/protomaps-to-r2.sh`; it writes `tiles/planet.pmtiles`),
set the tiles path to `/tiles/planet.pmtiles` in Admin › Settings › Map, and pick Protomaps in Admin › Operations › Map
tiles. Serving costs about one function call per tile request plus Vercel data transfer (metered as `tile_requests` and
`tile_bytes` in Admin › Costs); minimal cost mode switches maps to OpenFreeMap.

## Content-Security-Policy

Built at every deploy from the services that deployment has configured (the app's `server/security/csp.ts`, applied by the Routing Middleware, `middleware.ts`): OpenFreeMap always (the default map and every map's fallback), Mapbox only with `MAPBOX_PUBLIC_TOKEN`, Google
sign-in and Drive only with `GOOGLE_CLIENT_ID`; tiles always come from the site itself, so they add no host. Adding or removing a
service is an environment change, which takes effect on the next deploy. Pages also get a stricter
`Content-Security-Policy-Report-Only` (images only from Foursquare's CDN and Wikimedia; Trusted Types for scripts);
violations of either are reported to `/api/v1/security/csp` and listed in Admin › Security with the policy in force.
When the report-only list stays empty for a few weeks, make it the enforced one (`strict` in `server/security/csp.ts`).
API responses always get `default-src 'none'`.

## Storage (two buckets, four folders)

Like a house and an off-site safe: everything the site uses lives in the primary bucket, `internetadventurer`; the backup
bucket, `internetadventurer-backup`, is long-term storage only (the monthly and yearly backups) with its own key, so a leaked
key for one never opens the other. Both are S3-compatible (Cloudflare R2 by default; any S3 store works) and both serve every
hosting design. Inside, every object sits under one top-level folder:

| Folder | What | Bucket | Storage class | ≈ a month today |
|---|---|---|---|---|
| `media/` | `photos/<member>/…`, `stickers/…`: copies of Foursquare images | primary | Standard (Admin can pick Infrequent Access) | cents |
| `backups/` recent | daily, weekly and on-demand database backups, the daily community roll-ups, `latest.json` | primary | Standard | ≈ $0.10 |
| `backups/` long-term | monthly and yearly database backups | backup | Infrequent Access (Admin) | ≈ $0.04 |
| `cache/` | `offline/v1/<member or public>/…`: offline-mode copies; safe to delete, they rebuild | primary | Standard | cents |
| `tiles/` | `planet.pmtiles` (≈ 120 GB), served by the site at `/tiles/` | primary | Standard | ≈ $1.80 |

Why recent backups stay in Standard: Infrequent Access bills every object for at least 30 days and charges for reads, and daily
backups are deleted after three days, so they'd cost about ten times their lifetime there. Only backups kept for months go to the
backup bucket. Admin › Backups › Storage shows every folder's size and monthly cost.

**What is set where.** Each bucket's keys live only in the environment: `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`
(primary) and `BACKUP_S3_ACCESS_KEY_ID` / `BACKUP_S3_SECRET_ACCESS_KEY` (backup), each an R2 API token scoped to one
bucket. Everything else (provider, Cloudflare account id or S3 endpoint, region, bucket names, storage classes) is set in
Admin › Backups › Storage, or with `ia storage set backup.bucket=… backup.provider=s3 backup.endpoint=https://…`.

**Turning on the backup bucket.** Create the bucket, create an R2 API token with Object Read & Write on that bucket only,
and set it as `BACKUP_S3_*`. The scheduler (or **Check now**, or `ia storage check`) writes, reads and deletes a test object
with those keys; only when that passes do long-term backups go there, each copied, checked (size and checksum) and only then
deleted from the primary bucket. If the check fails, they stay in the primary bucket and Admin shows the exact error.

**The November 2026 bucket move.** On 17 November 2026 the site's 4,665 files moved from `internetadventurer-backup` to
`internetadventurer`, the old backups there were deleted, and the backup bucket took its own token. The one-off tool that did
it has since been removed; moving buckets again means copying with `rclone` (or the R2 dashboard) and saving the new name
in Admin › Backups › Storage.

The code: `server/features/storage.ts` (where each key goes), `layout.ts` (settings, and moving backups between the two buckets).

## 5. Backups, retention and restore

- **What**: a backup is every table as gzip'd JSON Lines (member tables one file per member, read under that member's
  row security), plus the app's settings, migrations and (with `GITHUB_TOKEN`) the source tarball. A manifest lists
  every file. Stored at `backups/database/<id>/`: recent ones in the primary bucket, monthly and yearly ones in the backup bucket.
- **When**: daily at the hour set in Admin › Backups (or weekly), and before every restore.
- **Keep**: 3 daily, 4 weekly (both in the primary bucket), 6 monthly and every yearly (in the backup bucket). Always kept whatever the counts say:
  the newest data backup, every manual backup, every yearly backup. Each copy is about a fifth of the live database.
- **Guaranteed copies**: at least one complete data backup always exists; the daily master roll-up
  (`backups/community/latest.json.gz`) always exists; members' own exports never expire.
- **Deleted accounts**: a backup can hold a deleted member for at most **30 days**; then their files are deleted from
  every backup and their rows filtered out of shared tables (`archive.scrubDeleted`, run by the cron). A restore never
  brings a deleted account back.
- **Control**: Admin › Backups shows the running job with Pause, Resume and Stop. Stopping deletes the partial files.
  Restores (and the safety backup before one) can't be paused or stopped: half a restore is worse than either.
- **Restore**: Admin › Backups › Restore takes a safety backup, then reloads tables in dependency order.

## 6. Storage & budget (Admin)

Admin › Costs › Storage & budget shows R2 by folder (backups/database, backups/community, media/photos, media/stickers, cache, tiles) and Postgres by
table (geo tables highlighted), then a clear-out list with an estimated monthly saving per item:
expired sessions and magic links, old rate counters, security log over 30 days (as the privacy policy promises), finished race rooms over 30 days,
abandoned game runs, stale lobby presence, cost meter over 13 months, Google place links over a year, landmark image
links over 180 days, open-data facts for venues nobody has, backups past retention, unfinished backups, daily master
roll-ups over 30 days (monthly ones stay), photos of deleted accounts.

The safe ones (logs, counters, expired tokens, game leftovers) run weekly by themselves. Everything touching backups,
media or facts waits for you to tick it and confirm.

## 7. Environment variables

Only keys and boot settings live in the environment (Vercel on design A, SOPS secrets on B and C); everything else is set in the app's
Admin › Settings and Admin › Backups › Storage. The full list, with where to get each key, is the app's `docs/environment.md`; Admin ›
Settings shows which are set and which old names are safe to delete.

| Name | Needed for |
|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Postgres (pooled for the app, direct for migrations) |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `OWNER_EMAIL`, `CRON_SECRET` | Sessions, the site address, the administrator, the scheduler |
| `FOURSQUARE_CLIENT_ID`, `FOURSQUARE_CLIENT_SECRET`, `FOURSQUARE_WEBHOOK_SECRET` | Sign-in, sync, real-time pushes |
| `FOURSQUARE_PLACES_API_KEY` | The paid Places API (optional; production still has it as `FOURSQUARE_API_KEY_SECRET` until it is re-entered) |
| `RESEND_API_KEY` | Email |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | The primary bucket's token (production's secret is still `R2_SECRET_ACCESS_KEY` until re-entered) |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | The backup bucket's own token (long-term backups only) |
| `MAPBOX_PUBLIC_TOKEN`, `MAPBOX_SECRET_TOKEN` | Mapbox styles in the browser; Mapbox search from the server (optional) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_PLACES_API_KEY`, `FIRECRAWL_API_KEY` | Drive exports, Google place links, research (optional) |
| `GITHUB_TOKEN`, `VERCEL_API_TOKEN` | Source in backups and starting the jobs here; builds, domains and billed spend in Admin (optional) |
| `QUEUE_MODE` | `local` on designs B and C (the database queue); unset on Vercel |

The data jobs run in Vercel Sandbox and get their keys from the app's own environment, passed to each run: `CRON_SECRET`,
`HF_TOKEN`, `NOMINATIM_EMAIL` (enrichment; `MAPBOX_SECRET_TOKEN` only for `--only mapbox`), and the primary bucket's
`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` with its address and name from Admin › Backups › Storage (Protomaps writes
`tiles/planet.pmtiles` there, the Foursquare import `places/fsq-os/`). On Vercel the function's OIDC token starts the
sandbox; elsewhere set `VERCEL_TOKEN`, `VERCEL_TEAM_ID` and `VERCEL_PROJECT_ID`.
The optional `FSQ_DELTAS` variable points the import at Foursquare's own delta files (a path DuckDB can read, such as a
Places Portal download); without it the import works out what changed by comparing the new release with the last one.

**Foursquare Open Source Places, the whole world.** The `fsq_os` job copies each monthly release (about 100M places,
10 GB, Apache 2.0) into the primary bucket's `places/fsq-os/<release>/` as Parquet, shelved twice: by id (256 files by
the first two hex characters, sorted, 4,096-row groups) and by country (thin latitude strips run west to east), plus the
category tree, what changed since the last release (added, updated, removed, merged) and merge redirects carried
forward. `latest.json` switches to the new release only after the upload, and the release before it is kept. The app
never copies it into Postgres: `server/features/fsqos.ts` reads a file's footer once and then only the row groups a
query needs (one place is about 1 MB of reads), behind `/api/v1/places/open/:id`, `/near` and `/categories`. Storage
is about two copies of the release, roughly $0.30 a month on R2. Admin › Data shows the live release and its changes,
and Data freshness has Import now.

## 8. Scheduled work

| Job | Where | When |
|---|---|---|
| Sync steps, research, backups, master roll-up, media archive, cost meter, weekly clean-up, deleted-account scrub | Vercel Cron → `/api/v1/vercel/cron/schedule` | every 30 minutes |
| The world's places (UNESCO in full, park systems, trails, Park Service details), then a slice of the reference | Vercel Cron → `/api/v1/vercel/reference` (its own function, up to 300 s) | hourly, at :41 |
| Open places enrichment (2 vCPU, up to 4¾ h, at most $1.62) | Vercel Cron → `/api/v1/vercel/jobs/places` → Vercel Sandbox (or `uv run ops/jobs/places/enrich.py` on a Mac) | monthly, 7th |
| Protomaps planet to R2 (2 vCPU, up to 4 h, at most $1.36; only when Admin › Settings › Map › Protomaps tiles is set) | Vercel Cron → `/api/v1/vercel/jobs/tiles` → Vercel Sandbox | monthly, 3rd |
| Foursquare Open Source Places (the whole world) to R2 (8 vCPU, up to 5 h, at most $6.82) | Vercel Cron → `/api/v1/vercel/jobs/fsq_os` → Vercel Sandbox (or `uv run ops/jobs/places/fsq_os_to_r2.py`) | monthly, 12th |
| External link audit | `mise run links` | before a release, by hand |
| Tests, types, lint, e2e | `mise run check`, enforced by `.githooks/pre-push` | every push to `main` |

The data jobs need Admin › Settings › Operations › Run data jobs in Vercel Sandbox on (paid compute, off by default). A job
starts only if its most it could cost fits under the monthly cap (default $10); when it ends, `ops/jobs/sandbox-run.sh` reports back,
the run is charged for its real length (most are far below the most), and the sandbox stops. A sandbox command runs at most 5 hours, so each job's limit sits under that; the job gets
five minutes less, so the wrapper always reports. While a job runs it sends the end of its log every 10 minutes (the
sandbox's own log is gone once it stops), and a run that never reports is settled at its limit and flagged. Admin › Data shows each
job's last run, its exit code and the end of its log. GitHub Actions stays paused (billing): CI runs locally with `mise run check`.

## 9. The admin dashboard

`/administration` is the jump-off point (old `/admin` links redirect): sign-up requests with one-tap approve (and approve all), members, activity, page views,
spend vs budget with the cost mode switch, and a "needs attention" list (failing syncs, missing storage or email,
failed backups or builds, missing Vercel variables, server errors, a non-normal cost mode). Tabs:
**Members**, **Analytics** (members, sign-ups a week, page views a day, most viewed pages, most common page → page
flows, server errors and slow routes, all anonymous counts in `ui_daily`), **Operations** (Vercel builds, domains,
environments; the sync fleet; search engines; research; map tiles; ops tokens for `ia`), **Data** (the freshness of
everything we depend on, with a refresh for each; open data; paid Foursquare data), **Costs** (spend by provider,
forecast, threshold, spike guard, low-cost mode; storage & budget), **Security**, **Backups**.

## Offline mode

If the database (Neon) stops answering, Internet Adventurer stays up, read-only. Every successful API read is also
written to a durable cache in Cloudflare R2 (`cache/offline/v1/<member or public>/…`, at most every 6 hours per page and
viewer, 24 in low-cost modes). The first failed query trips a 20-second circuit breaker on that server; while it's
open, reads are answered from the cache (marked `X-IA-Offline: <saved at>`, and the app shows a banner), writes get a
clear "read-only for now" 503, and rate counters (which live in Postgres) fail open while the edge firewall keeps
limiting volume. Members stay signed in: a signed `ia_offline` cookie (HMAC with `BETTER_AUTH_SECRET`, 30 days) is
refreshed while the real session is good, consulted only during an outage, and cleared once the session is gone. The
rest already degrades on its own: map tiles fall back to self-hosted Protomaps on R2, public pages to the deploy-time
snapshot, Foursquare outages to disaster mode (email sign-in), and each browser keeps its own offline copy. Admin › Data
and `ia offline` show how much is saved. What it can't cover: Vercel itself or R2 being down.

## The `ia` command line

`ia` is one command line for the whole repository, built on citty in `packages/cli` (one file per group of commands;
`mise run ia -- --help`, or `pnpm --filter @internetadventurer/site link --global` for a global `ia`; every command has
`--help`). It does from a terminal what Admin does: `status`, `costs` (`mode`, `set`, `clear-spike`), `data`
(`refresh <id> [source]`), `offline`, `members`, `approve`/`deny`, `sync`, `backup`, `storage`, `cleanup`, `tokens`,
`content`, `api` for anything else under `/api/v1/admin/`. It runs the pipelines: `jobs` (Sandbox jobs' last runs and
spend; `jobs run places|fsq_os|tiles`), `world` (`status`, `refresh`, `former`), `wikidata` (`queue`, `audit`,
`approve`, `reject`, `run`), `datarepo` (the data repository's `ia-data`, flags passed through), `ops` (`check`, and
`job places|fsq_os` to run a data job on this machine). And it gates shipping: `check` (the same steps as
`mise run check`, `--only types|docs|skills|tests|ops`) and `deploy` (check, then push `main`). It authenticates with a personal ops token (Admin › Operations › Ops tokens;
shown once, stored as a SHA-256 hash; works on the admin API only; `ia login` keeps it in the macOS keychain).
`--url https://internetadventurer.vercel.app` targets the Vercel host; `--direct` runs the same routes in-process
against `DATABASE_URL` for when the app itself is down.

## 10. Runbook

- **Site is slow or erroring**: `ia status`, Vercel › Logs (runtime errors first), then Admin › Operations. A wave of
  503s with "database" means Neon: check its status page; offline mode serves saved reads meanwhile (`ia offline`).
- **Bill climbing**: `ia costs` (or Admin › Costs) shows which provider; `ia costs mode low` at once; look for a bot in
  Admin › Security.
- **Data out of date**: `ia data` lists what's due or stale; `ia data refresh <id>`.
- **Sync stuck for a member**: Admin › Members › the member › retry. "Rate limited" resolves on its own.
- **Foursquare down**: the health probe flips after three failures; magic-link sign-in turns on automatically.
- **Backup failed**: Admin › Backups shows the error; Stop it (deletes partial files) and start a new one.
- **Restore**: pick a backup, confirm; a safety backup runs first. Expect a few minutes per 100k rows.
- **Maps blank**: switch Admin › Map tiles back to OpenFreeMap; check the tiles path in Admin › Settings › Map and that `tiles/planet.pmtiles` exists in the primary bucket (Admin › Backups › Storage).
- **Dead external links**: `pnpm --filter @internetadventurer/site exec tsx scripts/check-links.ts` lists each with the
  file it's in (the weekly workflow that opened an issue is paused with GitHub Actions).

## Paid place data (Foursquare Places API): policy and cost analysis

**Policy: don't pay for place data.** Everything members sync with their own Foursquare login (checkins, venues with
ratings and prices, lists, tips, photos) is free, and open data (Nominatim, Overture, Foursquare Open Source Places,
Wikidata) fills in neighborhoods, categories and collections. The paid Places API is only for three extras, and only
when Admin › Data › Paid APIs allows it:

| Extra | Call | When it would run |
|---|---|---|
| Top-rated city lists | 1 Pro search per city | the first time any member's sync wants that city |
| Collection site matching | 1 Pro search per site | the first time a journey plan needs that UNESCO site, park or wonder |
| Details when a member's quota runs out | 1 Premium details per place | only if the member's own (free) Foursquare quota is exhausted |

How it's kept to a minimum (`server/features/paidplaces.ts`):

- **Master switch, off by default.** "Allow paid Foursquare calls" off means no paid call is ever made; stored answers
  still serve everyone. Each extra also has its own switch.
- **Fetched once, shared, never refreshed on its own.** Every paid answer is stored in `paid_places` (the place exactly
  as Foursquare returned it) and `paid_searches` (the ranked ids for a city or site). A second member, a new month or a
  re-plan reuses it at no cost. The old design searched up to 60 cities per member every month.
- **Monthly dollar cap, default $40**, priced with Foursquare's tiers on the month's running total, shared atomically by
  all members (`service_quota` rows `places_pro` / `places_premium`). A $0 cap means no calls at all. Low-cost and minimal
  cost modes also make no paid calls.
- **Re-sync only with an estimate.** Admin › Data › Paid APIs shows what re-fetching each scope (city lists, site matches, place
  details, everything) would cost at this month's rates, and how many months the cap spreads it over; the request must
  quote that estimate (`RESYNC <scope> $<amount>`). Re-sync clears the stored answers so each is fetched again, once,
  when needed, with the switches and cap still applying.

Prices (per 1,000 calls in a calendar month): Pro: first 500 free, $15 to 100k, $12 to 500k, $9 above. Premium:
$18.75 to 100k, $15 to 500k, $11.25 above.

**What paying for everything would cost at 10,000 members** (`python3 ops/docs/models/paid_places_model.py`). "Place mentions"
are the places each member checked in to or saved; "unique places" removes the overlap between members. Today's real
numbers: one power user with 47,151 places, and 19,186 collection sites.

| Scenario (10,000 members) | Place mentions | Unique places | Cities | Naive: details for each member | Naive: city searches, every month | Ours: details once per place | Ours: cities + sites once | Months at $40 cap (details · searches) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Light (500 places each) | 5,000,000 | 3,000,000 | 8,000 | $58,500 | $7,192/month | $36,000 once | $400 once | 1,407 · 9 |
| Typical (1,500 places each) | 15,000,000 | 6,750,000 | 20,000 | $171,000 | $7,192/month | $78,188 once | $580 once | 3,165 · 13 |
| Heavy (5,000 places each) | 50,000,000 | 17,500,000 | 40,000 | $564,750 | $7,192/month | $199,125 once | $880 once | 8,205 · 19 |

Cities + sites alone (no place details): $580 once for the typical case; 13 months at the $40 cap.
At the $40 cap a month buys about 3,166 Pro calls or 2,133 Premium calls.

Reading it: a naive integration (every member paying for their own places, and re-searching 60 cities a month) costs
$59k–$565k up front and about $7,200 a month. Storing and sharing cuts the up-front cost by about two thirds, but paying
for every place is still $36k–$199k. That's why place details stay free (members' own logins) and the paid API is
reserved for city lists and site matching: **about $400–$880 once**, which the $40 cap spreads over 9–19 months.
Ongoing cost after that: only new cities and sites, typically a few dollars a month. With the master switch off (the
default) it is $0.

Free alternative worth building next: match collection sites against Foursquare Open Source Places (same place ids,
free) in `ops/jobs/places/enrich.py`, which would remove the site searches entirely.


## Keeping the stack current

Like servicing a car on a schedule rather than when it breaks: Renovate (`.github/renovate.json5`) opens grouped weekly
pull requests on Monday mornings: minor and patch updates of the pnpm workspace (one lockfile for every package) and the Python
packages, the toolchain in `mise.toml` (Node, pnpm and Python together), GitHub Actions and the container images, plus a monthly
lockfile refresh. It waits three days after a release, holds `@vercel/queue` at 0.11.0, and lists everything on its
Dependency Dashboard issue. It runs on Mend's side, so it keeps working while GitHub Actions is paused. It needs the free
[Renovate GitHub App](https://github.com/apps/renovate) installed on the `internetadventurer` organization. CI (types, knip, unit
and e2e tests) gates each one once GitHub Actions is back; while it's paused, check out the branch and run
`mise run check` before merging. The Node version lives in one place, `.node-version` (read by `setup-node`, mise and fnm), and
must match `engines.node` in `package.json` (Vercel reads that). Type-checking uses TypeScript 7.1 (the native compiler, on the 7.1 beta)
with `erasableSyntaxOnly`, so the source also runs under Node's built-in type stripping: no enums, namespaces or
constructor parameter properties. The open-places script (`ops/jobs/places/enrich.py`) pins its own Python deps in its
inline script header; Renovate proposes updates to those too, and after one merges, run the job once.
