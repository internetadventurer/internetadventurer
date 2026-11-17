# Architecture

Internet Adventurer turns a person's Foursquare and Swarm history into a map, a story, an archive and a game.
This document walks through how it's built and why, from the browser down to the bucket.

> **One-line mental model.** A library with one front desk: Vercel is the desk (it answers every request and runs the
> clock), Postgres is the stacks (everything live, each member's shelf locked to them), R2 is the off-site archive
> (backups, photos, the map), and Foursquare is the publisher whose books we keep a careful copy of.

```
 Browser (SolidJS app, service worker, offline cache)
    │  HTML / JS / prerendered pages / JSON snapshots  ◄── Vercel CDN (deploy-time build)
    │  /api/v1/*  (Hono)
    ▼
 Vercel Functions (Fluid compute, Node 26) ── Vercel Cron (30 min) ── Vercel Queues (sync steps)
    │                     │                          │
    ▼                     ▼                          ▼
 Neon Postgres       Cloudflare R2              Outside services
 (row-level security) (backups, media,          Foursquare (OAuth, API, push) · Resend (email)
                      master roll-ups,          OpenFreeMap / Protomaps / Mapbox (tiles)
                      Protomaps planet)         Overture · FSQ Open Places · Nominatim (enrichment)
                                                Wikidata · Firecrawl · Google Places (extras)
```

## 1. The platforms and how they work together

| Platform | Role | Why this one |
|---|---|---|
| **Vercel** | Hosting, functions, cron, queues, CDN, firewall | One deploy unit for the app and API; Fluid compute shares instances across requests so idle I/O (waiting on Foursquare) is nearly free; built-in cron and queues mean no extra worker service |
| **Neon Postgres** | The database | Serverless Postgres that scales to zero; branches for previews; real Postgres features we lean on: row-level security, `pg_trgm`, full-text search, JSONB |
| **Cloudflare R2** | Object storage | S3-compatible with **zero egress fees**, so downloading backups and serving map tiles costs nothing per byte |
| **Foursquare** | Identity and data | The source of truth for each member's history; OAuth gives us a token per member; real-time push tells us about new checkins |
| **Resend** | Email | Magic links and notices with good deliverability on a small free tier |
| **GitHub Actions** | Monthly data jobs, CI | Long-running, scheduled work (DuckDB enrichment, the 120 GB map copy) that doesn't fit in a function |

## 2. The code, by layer

- `web/`: SolidJS 2 + TanStack Router/Query + Tailwind 4. MapLibre 6 for every map (lazy-loaded). A service worker caches
  the shell and, on request, the member's data for offline use.
  - `lib/hubs.ts`: the app's own map (five hubs, each a shelf of pages) drives the sidebar, the mobile tab bar, hub
    pages and search, so navigation can't drift.
  - `lib/api.ts`: one `get()`; public paths fall back to deploy-time snapshots on a network error or 5xx.
  - `lib/basemap.ts`: one place decides the map tiles; falls back to OpenFreeMap on error.
- `server/`: Hono on Node. `app.ts` wires middleware (security, cost meter, auth, origin checks) and the routes.
  - `routes/`: thin HTTP handlers.
  - `features/`: the logic, one module per area (`trips`, `atlas`, `games`, `archive`, `costs`, `places`, `search`...).
  - `db/`: Drizzle schema, the client, and `withMember()` (row security scope).
  - `sync/`: the Foursquare sync engine.
- `scripts/`: build-time and maintenance scripts (snapshots, link audit, enrichment, Protomaps copy).
- `drizzle/`: SQL migrations, applied on every deploy before the build. `0000_baseline.sql` is the whole schema (roles,
  tables, row-level security, grants), squashed from the first 22 migrations in Nov 2026. It carries the timestamp of the
  last migration it replaced, so databases that already ran those skip it; new databases build from it. New changes
  go in new migrations after it (`npm run db:generate`, or `--custom` for SQL such as grants).
- `tests/` (Vitest, against a real Postgres and a fake Foursquare/S3) and `e2e/` (Playwright, the whole app).

## 3. Data flows

### Signing up and the first sync
1. The member taps *Sign in with Foursquare*; Better Auth runs the OAuth dance and stores the token in Neon
   (encrypted on disk by Neon, never sent to the browser).
2. The administrator approves the beta request in Admin › Members.
3. The sync engine plans the work as **steps** (checkins page by page, venues, lists, photos, tips, friends) and puts
   them on a Vercel Queue. Each step is small (a few seconds), idempotent and resumable: think of a librarian
   copying a book one chapter at a time and bookmarking where they stopped.
4. Rate limits are respected per member: when Foursquare says *slow down*, the step records when to resume and the
   member's sidebar shows it.
5. When the steps finish, derived views (trips, atlas, stats) are rebuilt and cached by data version.

### Staying current
- **Real-time push**: Foursquare calls our webhook (signed with `FOURSQUARE_WEBHOOK_SECRET`) on each new checkin.
- **Refresh**: every 20 hours (72 in low-cost mode, a week in minimal) a light pass picks up edits and deletions.
- The browser polls `/api/v1/status` every 20 seconds while open; a changed `data_version` refreshes only the views
  that depend on data.

### Reading a page
Browser → CDN (static, cached) → function → `withMember(uid)` opens a transaction as the `ia_member` role with
`app.user_id` set → Postgres row-level security shows only that member's rows → the feature module computes the
view (often from a per-version cache in `kv`) → JSON with ETag (a repeat read is a cheap 304).

### Public pages
Public views (home, community, explorer profiles, games, features) use only aggregates of members whose page is
public (the default), cached at the CDN (`s-maxage`, scaled up in low-cost/minimal mode). At deploy time `scripts/snapshot.ts` also
writes JSON snapshots and prerendered HTML for them: the site keeps working, readable, even if the API or
database is down.

## 4. Processing

- **Trips** are inferred from checkins: a member's home areas are learned from where they check in most, and a trip is a
  run of checkins away from home, split at long gaps. Members can rename, merge, split and hide trips.
- **Atlas** maps venues to countries, admin-1 regions and cities (normalizing Foursquare's free-text states against
  Natural Earth boundaries).
- **Best of / scores** blend Foursquare ratings, the member's own visits and popularity.
- **Wonders / collections** match venues to curated landmark sets (UNESCO, wonders, national parks...) by distance.
- **Open places enrichment** (monthly, `ia/jobs/places/enrich.py` in internetadventurer-operations): DuckDB reads only the Parquet row groups whose
  bounding boxes touch our venues in Overture and Foursquare Open Source Places; Nominatim reverse-geocodes each venue
  once at 1 request/second. Facts are merged (sources fill gaps, never blank each other) into `place_facts`, a shared
  table keyed by venue id. The job never holds database credentials: it pulls the venue list and posts facts back
  through two endpoints guarded by the cron secret.
- **Search** is Postgres only: `pg_trgm` trigram indexes give typo-tolerant name matching (explorers, venues, lists,
  landmarks); a full-text index over `place_facts.search_text` finds venues by neighborhood, alias or kind. Members
  search their own places under row security; visitors see public explorers and landmarks.
- **Games** draw daily rounds from curated landmarks, fixed per day for everyone; live races poll Postgres.

## 5. The media library

- Photos are the member's own Foursquare photos. By default the app proxies them from Foursquare's CDN.
- The **media archive** copies, nightly, every sticker image and the photos of the administrators (and anyone the
  administrator lists) into R2 at `media/photos/<member>/<photo>`; `media_archive` records each copy.
- Serving a photo tries the archived original first (it outlives Foursquare's CDN), then Foursquare, then the
  archive again for thumbnails. Another member can never read someone else's archived photo.
- Photos are labelled with the open-data landmark and neighborhood of their venue (journal captions, alt text).
- Admin › Storage & budget shows the library's size and clears photos of deleted accounts.

## 6. Backup and restore

- A backup is a **job** stored in `app_state.backup_job`, advanced a little at a time by the cron (or by the
  administrator's *Keep going*): one step per table, and per member for member tables (read under that member's row
  security), written in parts of gzip'd JSON Lines to `backups/database/<id>/tables/`. A manifest completes it.
- The app section (settings, migrations, optionally the source tarball) means a backup can rebuild the app, not just
  the data.
- **Pause / resume / stop**: a paused backup holds its slot (nothing else starts) and resumes from the same step;
  stopping deletes its partial files. Restores can't be paused or stopped.
- **Restore** first takes a safety backup, then truncates and reloads tables in foreign-key order, skipping accounts
  deleted since (`deleted_users`).
- **Retention**: 3 daily, 4 weekly, 6 monthly, all yearly, always the newest data backup and every manual one.
- **Deleted accounts** are scrubbed from every backup 30 days after deletion.
- **Daily master roll-up**: one gzip'd JSON of all public aggregates (`backups/community/<day>.json.gz` and
  `latest.json.gz`), the "if everything else disappears" copy.
- **Disaster mode**: if Foursquare sign-in fails two probes in a row (one per 30-minute tick, so about an hour),
  magic-link sign-in turns on so members can still reach and download their copy.

## 7. Cost control

A meter in the request middleware counts requests and CPU time; mailers and Firecrawl count their own units. Every 30
seconds the counts flush to `usage_daily`. `costs.mode()` prices the month at list rates and picks normal, low-cost or
minimal against the budget; the mode's **effects** (cache multiplier, refresh interval, paid extras, rooms, polling,
snapshots) are read synchronously wherever they matter, and published to the browser in `/api/v1/public/config`.
See the [operations guide](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/operations.md) §3 for the scenarios and §4 for the forecast.

**Paid place data** has its own gate (`server/features/paidplaces.ts`), like a library's interlibrary loans: the first
request for a book is ordered and paid for, then it stays on the shelf for everyone. Every paid Foursquare Places answer
(a city's top-rated search, a collection site's match, a place's details) is stored in `paid_places` / `paid_searches`
and shared by all members; nothing re-fetches on its own. Before any call: the master switch (off by default), the
feature's switch, the cost mode, and a monthly dollar cap (default $40) priced with Foursquare's tiers and reserved
atomically in `service_quota`. Admin › Operations shows spend and re-syncs only after quoting an estimate. Open data
freshness (Nominatim, Overture, FSQ OS Places, Wikidata) lives in `server/features/datasources.ts`, with a forced
refresh that marks a provider stale for its next run. The cost analysis is in the [operations guide](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/operations.md).

## 8. Security

- **Row-level security** with `FORCE` on every member table: even a bug in a query can't read another member's rows.
- **Rate limits and auto-blocks** per IP and per member (sign-in, magic links, game answers, public reads, search,
  exports, writes), escalating on repeat offences; Admin › Security shows and lifts them.
- **Origin checks** on writes; signed webhooks; secrets only in Vercel environment variables.
- **Content-Security-Policy built from what's configured** (`server/security/csp.ts`, applied by `vercel.ts` at each
  deploy, served by the CDN): like a guest list drawn up from the invitations actually sent, a host is allowed only while
  its feature is on (Mapbox with `MAPBOX_PUBLIC_TOKEN`, Google sign-in and Drive with `GOOGLE_CLIENT_ID`; tiles always come from the site
  itself); no wildcards, no inline scripts, `frame-ancestors 'none'`, `object-src 'none'`.
  A stricter successor (images only from Foursquare's CDN and Wikimedia, Trusted Types) runs as
  `Content-Security-Policy-Report-Only`; browsers report what either would block to `/api/v1/security/csp`, sampled into
  the security log and shown in Admin › Security with the policy in force. API responses get `default-src 'none'`.
- **Map tiles from our own origin**: with the tiles path setting at `/tiles/planet.pmtiles` the app streams byte ranges of the planet
  from a private R2 bucket at `/tiles/`, so no tiles host enters the policy, no bucket is public and no DNS change is
  needed. Whole-file requests are refused (map clients always ask for ranges); minimal cost mode switches maps to
  OpenFreeMap, which costs us nothing.
- **Least exposure**: public pages show only totals (countries, places, scores); checkins, times and homes are never public, and a member can make even the totals private.

## 9. Fault tolerance, in one list

- Public pages: CDN cache → deploy-time snapshot → prerendered HTML.
- Database down: 503 with Retry-After; snapshots serve public pages.
- Foursquare down: sync pauses; magic-link sign-in; archived photos.
- Map tiles down: automatic fallback to OpenFreeMap.
- A section of a page fails: `<Safe>` boundaries show a small "Try again" instead of a blank page.
- Offline: the member's saved copy in the service worker cache.
- A deploy goes bad: Vercel instant rollback; migrations are additive.
