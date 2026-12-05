<img src="assets/banner-architecture.svg" alt="Architecture: How it's built and why, from the browser down to the bucket." width="100%" />

Internet Adventurer turns a person's location history, from Foursquare, Swarm and other sources, into a map, a story, an archive and a game. This is
how it's built and why, from the browser down to the bucket. For the step-by-step detail (the sync engine, trips,
scores), see [How it works](how-it-works.md).

> [!TIP]
> **One mental model.** A library with one front desk. Vercel is the desk: it answers every request and runs the
> clock. Postgres is the stacks: everything live, each member's shelf locked to them. The two R2 buckets are the
> reading room and the off-site safe: everything the site uses (media, the offline copy, the map, recent backups) in
> one, the backups kept for months, with their own key, in the other. Foursquare is the publisher whose books we keep
> a careful copy of.

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#e6f3fc", "primaryTextColor": "#0d1321", "primaryBorderColor": "#155e95", "lineColor": "#4a5262", "secondaryColor": "#e9f6ee", "tertiaryColor": "#f6f8fb", "fontFamily": "Atkinson Hyperlegible Next, system-ui, sans-serif"}}}%%
flowchart TB
  subgraph client["Browser"]
    APP["SolidJS app<br/>service worker · device copy"]
  end
  subgraph vercel["Vercel"]
    CDN["CDN<br/>assets · prerendered pages · snapshots"]
    MW["Routing Middleware<br/>computed security policy"]
    FN["Functions<br/>Hono API · Node 26"]
    CRON["Cron · every 30 min"]
    QUEUE["Queues · sync passes"]
  end
  subgraph data["Data"]
    PG[("Neon Postgres<br/>row-level security")]
    R2A[("R2 internetadventurer<br/>media · cache · tiles · places · recent backups")]
    R2B[("R2 internetadventurer-backup<br/>monthly + yearly backups · own key")]
  end
  subgraph outside["Outside services"]
    FSQ["Foursquare<br/>OAuth · API · push"]
    MAIL["Resend"]
    OPEN["Open data<br/>Overture · OSM · Wikidata"]
    MAPS["OpenFreeMap · Mapbox"]
  end
  APP --> CDN & MW
  APP -->|/api| FN
  APP --> MAPS
  CRON & QUEUE --> FN
  FN --> PG & R2A & R2B
  FN <--> FSQ
  FN --> MAIL & OPEN
```

## 1. The platforms

| Platform | Role | Why this one |
|---|---|---|
| [Vercel](https://vercel.com) | hosting, functions, cron, queues, CDN, firewall, routing middleware | one deploy unit for the app and API; Fluid compute shares instances, so time spent waiting on Foursquare is nearly free; built-in cron and queues mean no extra worker service |
| [Neon](https://neon.tech) Postgres | the database | serverless Postgres that scales to zero; real Postgres features we lean on: row-level security, `pg_trgm`, full-text search, JSONB |
| [Cloudflare R2](https://developers.cloudflare.com/r2/) | object storage, two buckets | S3-compatible with **no egress fees**, so serving map tiles and downloading backups costs nothing per byte; any S3 store works instead |
| [Foursquare](https://foursquare.com/developers/home) | identity and data | the source of each member's history; OAuth gives a token per member; push announces new checkins |
| [Resend](https://resend.com) | email | approvals, sign-in links and notices |
| [Vercel Sandbox](https://vercel.com/docs/sandbox) | the monthly data jobs | long-running work (the open-places enrichment, the worldwide places import, the 120 GB map copy) that doesn't fit in a function: a microVM clones this repository at the deployed commit and runs `ops/jobs/`; paid compute behind an Admin switch and a monthly cap (`server/features/jobs.ts`) |

GitHub Actions is paused (billing), so every check runs locally with `mise run check` before a push.

Vercel is the primary and only live deployment. Hetzner Cloud is the cold standby: the same app as one container on
Kubernetes ([self-hosting](../ops/docs/self-hosting.md)), written down as code in `ops/` with nothing running, about
an hour to stand up from the latest backup. GKE is a worked third option. All three keep the same R2 buckets.

| Design | Role | A month today | At 10× today |
|---|---|---:|---:|
| Vercel + Neon + R2 | primary | ≈ $47 | ≈ $347 |
| Hetzner, cold | standby | ≈ $0.09 | ≈ $0.09 |
| Hetzner, active (Talos, 3 × CPX22; ≈ $36 on CX23) | after a failover | ≈ $84 | ≈ $85 |
| GKE Standard (zonal) | third option | ≈ $124 | ≈ $125 |

Admin › Costs › Hosting designs shows each line; `apps/site/server/features/hosting.ts` mirrors
`ops/docs/models/hosting.py`, and its test pins both to the same numbers.

## 2. The code, by layer

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#e6f3fc", "primaryTextColor": "#0d1321", "primaryBorderColor": "#155e95", "lineColor": "#4a5262", "secondaryColor": "#e9f6ee", "tertiaryColor": "#f6f8fb", "fontFamily": "Atkinson Hyperlegible Next, system-ui, sans-serif"}}}%%
flowchart LR
  subgraph web["web/"]
    RO["routes/"] --> LI["lib/ api · hubs · admin-nav · links"]
    RO --> CO["components/"]
  end
  subgraph server["server/"]
    AP["app.ts<br/>middleware"] --> RT["routes/"] --> FE["features/"]
    FE --> DBL["db/ withMember()"]
    FE --> CFG["config.ts settings"]
    FE --> ERR["errors.ts problems"]
    SY["sync/ engine"] --> DBL
  end
  LI -->|HTTP| AP
  EP["api/ · middleware.ts · node.ts<br/>entry points"] --> AP
```

| Where | What lives there |
|---|---|
| `web/src/routes/` | one file per page, lazy-loaded |
| `web/src/lib/` | `api.ts` (one `get`/`post`, snapshot fallback for public pages, `ApiError` and `errText`), `hubs.ts` (the five hubs: sidebar, tab bar, search and "More in…" all follow it), `admin-nav.ts` (the admin's sections), `links.ts` (every third party: site, console, keys, billing), `basemap.ts` (one place decides the map tiles, falling back to OpenFreeMap), `maplibre.ts` (the map library, loaded only when a map nears the screen) |
| `web/src/lib/i18n.ts`, `web/src/locales/` | translations: English, Spanish, Catalan, French and German, one dictionary each ([Localization](localization.md)) |
| `web/src/components/` | shared UI: maps, charts, `Safe` error boundaries, `External`/`AdminLink`, the layout |
| `web/src/features/platform/` | the developer platform section: its frame and sub-navigation (`shell.tsx`), highlighted code (`code.tsx`), each operation's example in seven languages (`snippets.ts`), the one-time secret dialog (`secret.tsx`), app logo and usage (`parts.tsx`), case studies |
| `web/public/sdk/` | the client libraries, curl examples and Postman collection, generated from the OpenAPI document by `scripts/sdks.ts` |
| `apps/mobile/` | the iOS and Android app (Expo, React Native): sign in, check in, check-ins; a client of the public API ([its README](../apps/mobile/README.md)) |
| `web/src/index.css`, `web/src/components/ui/` | the [design system](design-system.md): tokens (colour by job, type, radius, focus) and the shared `Button`, `Badge`, `Card` and `Audience`, used by the public pages and the admin alike |
| `server/app.ts` | the middleware chain: request ids, settings load, cost meter, body limits, origin checks, sessions, offline mode, the problem-response error handler |
| `server/routes/` | thin HTTP handlers |
| `server/features/` | the logic, one module per area (`trips`, `atlas`, `archive`, `storage`, `layout`, `costs`, `offline`, `search`, `setup`…) |
| `server/db/` | the Drizzle schema, the client and `withMember()` |
| `server/sync/` | the Foursquare sync engine |
| `server/config.ts` | the settings registry: every setting's default and validation, and which environment names hold keys |
| `server/errors.ts` | turns any error into a specific, safe problem response |
| `api/`, `middleware.ts`, `server/node.ts` | entry points: Vercel Functions, Vercel Routing Middleware, and the self-hosted server |
| `drizzle/` | SQL migrations, applied on every deploy; `0000_baseline.sql` is the whole schema up to Nov 2026, squashed |

## 3. Data flows

### Signing up and the first sync

1. The member creates an account with their email (Better Auth), then connects an import source such as Swarm from
   Account › Connections. The source's OAuth token is stored in Neon (encrypted, never sent to the browser).
2. The administrator approves the request in Admin › Members, and an email goes out.
3. The sync engine plans the work as small, idempotent, resumable steps (checkins page by page, venues, lists,
   photos, tips, friends) and runs them as budgeted passes from Vercel Queues: a librarian copying a book one chapter
   at a time, bookmarking where they stopped.
4. Rate limits are respected per member: when Foursquare says *slow down*, the step records when to resume and the
   sidebar shows it.
5. When the steps finish, derived views (trips, atlas, stats) are rebuilt and cached by data version.

### Staying current

- **Real-time push:** Foursquare calls our webhook (signed with `FOURSQUARE_WEBHOOK_SECRET`) on each new checkin.
- **Refresh:** every 20 hours (72 in low-cost mode, a week in minimal) a light pass picks up edits and deletions.
- The browser polls `/api/v1/status` while open; a changed `data_version` refreshes only the views that depend on it.

### Reading a page

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#e6f3fc", "primaryTextColor": "#0d1321", "primaryBorderColor": "#155e95", "lineColor": "#4a5262", "secondaryColor": "#e9f6ee", "tertiaryColor": "#f6f8fb", "fontFamily": "Atkinson Hyperlegible Next, system-ui, sans-serif"}}}%%
sequenceDiagram
  participant B as Browser
  participant C as CDN
  participant A as API
  participant P as Postgres
  participant O as Offline cache (R2)
  B->>C: the app (cached)
  B->>A: GET /api/v1/… (If-None-Match)
  A->>P: withMember(uid): role ia_member, app.user_id
  P-->>A: only this member's rows
  A->>O: save a copy (at most every 6 hours)
  A-->>B: JSON with ETag, or 304
  Note over A,O: database down? answer from the copy, mark it X-IA-Offline
```

### Public pages

Public views (home, community, explorer profiles, games, features) use only aggregates of members whose page is
public (the default), cached at the CDN and scaled up in low-cost modes. At deploy time `scripts/snapshot.ts` also
writes JSON snapshots and prerendered HTML, so public pages stay readable even if the API or database is down.

## 4. Storage: two buckets

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#e6f3fc", "primaryTextColor": "#0d1321", "primaryBorderColor": "#155e95", "lineColor": "#4a5262", "secondaryColor": "#e9f6ee", "tertiaryColor": "#f6f8fb", "fontFamily": "Atkinson Hyperlegible Next, system-ui, sans-serif"}}}%%
flowchart LR
  APP["the app"] -->|S3_* keys| A[("internetadventurer<br/>media/ · cache/ · tiles/ · places/ · content/<br/>daily + weekly backups (Standard)")]
  APP -->|BACKUP_S3_* keys| B[("internetadventurer-backup<br/>monthly + yearly backups<br/>(Infrequent Access)")]
  A -. "long-term backups, once the backup bucket passes its check" .-> B
```

- **Two buckets, two keys.** Everything the site uses lives in `internetadventurer`: media, the offline cache, the world's places, the map
  tiles, images uploaded in Admin › Content and the recent backups. `internetadventurer-backup` is long-term storage only: the monthly and yearly backups, in
  Infrequent Access, with its own token, so a leaked key never opens both.
- **Short-lived backups stay in Standard.** Infrequent Access bills every object for 30 days and charges for reads, and a
  daily backup is gone in three days, so it would cost about ten times its life there. `storage.place()` decides by the
  backup's tags; the archive keeps the list of long-term backups in step.
- **Settings in the admin, keys in the environment.** Provider (R2 or any S3 store), account or endpoint, region,
  bucket names and storage classes are set in Admin › Backups › Storage; only the keys are environment variables.
- **The backup bucket earns its place.** Long-term backups go there only after a check (write, read, delete) passes with
  its own keys. The scheduler runs the check as soon as the keys appear, and again after any change.
- **Moves are verified.** Moving a backup between the two buckets copies server-side, checks the copy has the same
  size and checksum, and only then deletes the original. Reads look in the other bucket until each object has moved.
- **Map tiles from our own origin.** The Protomaps planet sits in `tiles/` and is streamed by the app at `/tiles/` in
  byte ranges, so no bucket is public and no tiles host enters the security policy.

## 5. Settings, keys and errors

**Where each value lives.** Like a building: the keys are held by the locksmith (the environment), the floor plan is on
the wall (a few boot settings), and the furniture is arranged by whoever lives there (settings in the database).

| Kind | Examples | Where | Changed in |
|---|---|---|---|
| Keys | `FOURSQUARE_CLIENT_SECRET`, `S3_ACCESS_KEY_ID`, `RESEND_API_KEY` | environment | Vercel (or a Kubernetes Secret); see [environment.md](environment.md) |
| Boot settings | `DATABASE_URL`, `BETTER_AUTH_URL`, `OWNER_EMAIL` | environment | the same |
| Settings | email sender, map tiles path, limits, open-data endpoints, buckets | `app_state` in Postgres | Admin › Setup, then Admin › Settings |

`setting()` is synchronous: each server caches settings for 30 seconds and reloads them at the start of a request.
Settings are never read from the environment.

**Errors people can act on.** Every failed request answers with a problem object (RFC 9457): what broke, what to do,
the status, a short code and a reference that matches the server log line. Failures of the database, Foursquare,
storage, outside services, timeouts and bad input are named specifically; administrators also see the raw message of
an unexpected error, with credentials scrubbed. The app shows the same detail wherever an error appears.

**Error pages share one scene** (`web/src/components/ErrorScene.tsx`, words in `web/src/lib/lost.ts`): a lost explorer
on a folded map. An unknown address is "off the map" (404): it guesses a mistyped page, offers four places to go, is
never indexed, and shows even to signed-out visitors. A failed page is a storm (500), or "a fresh map" after a deploy,
or "no signal" when offline. Each shows a travel fact and, when there is one, a request reference with a copy button.
The same scene is built into static `404.html` (missing files) and `500.html`. Vercel serves `500.html` for platform
errors only on Enterprise plans (custom error pages) and fills in its `::vercel:REQUEST_ID::` token. The self-hosted
server serves both pages itself and fills in the token. Motion lasts a few seconds and is skipped for reduced motion.

## 6. Processing

- **Trips** are inferred from checkins: home areas are learned from where a member checks in most, and a trip is a
  run of checkins away from home, split at long gaps. Members rename, merge, split and hide them.
- **Atlas** maps venues to countries, admin-1 regions and cities, normalising Foursquare's free-text states against
  boundaries.
- **Best of / scores** blend ratings, the member's own visits and lists, and popularity.
- **Wonders / collections** match venues to curated landmark sets (UNESCO, national parks, wonders…) by distance.
- **Open places enrichment** (monthly, the `places` job in Vercel Sandbox): DuckDB reads only the Parquet
  row groups whose bounding boxes touch our venues in Overture and Foursquare Open Source Places; Nominatim
  reverse-geocodes each venue once at one request a second. Facts are merged (sources fill gaps, never blank each
  other) into the shared `place_facts`. The job holds no database credentials: it pulls the venue list and posts facts
  back through two endpoints guarded by the cron secret.
- **Foursquare Open Source Places, the whole world** (monthly, the `fsq_os` job in Vercel Sandbox): every
  place (about 100M), the category tree, what changed since the last release and merge redirects, copied into the
  primary bucket's `places/fsq-os/<release>/` as Parquet shelved twice: by id (256 files, sorted) and by country (thin
  latitude strips). It never enters Postgres: `server/features/fsqos.ts` reads a file's footer once, then only the row
  groups whose min/max statistics can hold the answer, like opening one drawer of a card catalogue instead of the
  whole cabinet. Members can look up any place with every column (`/api/v1/places/open/:id`, following merges), list
  open places near a point (`/near`) and read the category tree (`/categories`).
- **Tours** (`server/features/tourdefs.ts`, `tours.ts`) are finishable sets of places: a collection, a Wikidata query
  (built into the shared `tour_stops` by the same queue that builds the collections, one `tour:<key>` source each) or
  a curated route (`server/data/tours.json`), an OpenStreetMap route relation through Overpass (also built into
  `tour_stops`, as sampled stretches) or claims in the place reference (Michelin stars). Progress reuses the
  collections' matching (`matchSites`) against the member's checkins, their visits of any age and ~1 km cells of their
  recent location history, plus stops they tick by hand (`tour_ticks`).
- **Seasons** (`server/features/seasons.ts`): the reference tick fetches five years of daily weather from Open-Meteo
  for a few places a day (wanted places first, capped by `limits.climate_daily`) and stores twelve monthly normals as a
  `climate_normals` claim; members' checkins per city and month are published with their community stats
  (`user_city_months`) and shown only as aggregates of three or more explorers (also grouped by each member's home
  region); public holidays come from Nager.Date and school holidays from the OpenHolidays API (ODbL: in memory by
  default) when a dated trip needs them. Members' own holidays are a private table (`member_holidays`).
- **Planner** (`server/features/planner.ts`): planned trips, their agenda items, checklist and travellers live in
  server-owned tables (`planned_trips`, `trip_items`, `trip_checks`, `trip_members`); every read and write checks the
  member is on the trip, and what one traveller sees of another comes from the other's own circles
  (`circles.grantFor`). Group proposals, each traveller's dates (`trip_prefs`), ticks from check-ins, the recap and
  read-only links (`trip_links`, token hashes only) live in `groupplan.ts`; ideas from Wikivoyage and the AI draft
  (Anthropic Messages API, metered in `service_quota` "ai_cents" against `ai.monthly_usd`) in `tripideas.ts`.
- **Search** is Postgres only: `pg_trgm` for typo-tolerant names, full-text over `place_facts.search_text` for
  neighbourhoods, aliases and kinds. Members search their own places under row security.
- **Games** draw daily rounds from curated landmarks, the same for everyone each day; live races poll Postgres.

## 7. Media library

- Photos are the member's own Foursquare photos, proxied from Foursquare's CDN by default.
- The **media archive** copies, nightly, every sticker image and the photos of the administrator (and anyone the
  administrator lists) into `media/photos/<member>/<photo>` in the primary bucket.
- Serving a photo tries the archived original first, then Foursquare. Nobody can read someone else's archived photo.
- Photos are labelled with the landmark and neighbourhood of their venue (journal captions, alt text).

## 8. Backup and restore

- A backup is a **job**, advanced a slice at a time by the scheduler: one step per table, and per member for member
  tables (read under that member's row security), written as gzip'd JSON Lines under `backups/database/<id>/`. A
  manifest completes it; the app section (settings, migrations, optionally the source) means it can rebuild the app.
- **Pause, resume, stop** a running backup; **pause the schedule until a date**; **purge backups older than a day and
  start fresh**; or **delete every backup** (typed confirmation). Restores can't be paused or stopped.
- **Restore** first takes a safety backup, then reloads tables in foreign-key order, skipping accounts deleted since.
- **Retention:** 3 daily, 4 weekly, 6 monthly, all yearly, always the newest data backup and every manual one.
- **Deleted accounts** leave every backup 30 days after deletion, and their offline copies at once.
- **Daily community roll-up:** one gzip'd JSON of all public aggregates, the "if everything else disappears" copy.

## 9. Offline mode and fault tolerance

When the database stops answering, a circuit breaker trips: reads are answered from the offline copies in the
primary bucket (marked with `X-IA-Offline`, and a banner in the app), members stay signed in through a signed cookie,
and writes get a clear 503 with Retry-After until it's back.

| What fails | What happens |
|---|---|
| The database | offline copies serve reads; writes wait; public pages come from snapshots |
| Foursquare | sync pauses; after two failed probes, email sign-in turns on; archived photos still load |
| Map tiles | maps fall back to OpenFreeMap on their own |
| One part of a page | a `Safe` boundary shows that part's specific error and *Try again*; the rest stays |
| The network | the member's saved copy on their device |
| A bad deploy | Vercel instant rollback; migrations are additive |
| A traffic spike or a rising bill | the cost guard switches to low-cost or minimal mode on its own |

## 10. Cost control

A meter in the middleware counts requests and CPU time; mailers, Firecrawl and tile serving count their own units;
the AI draft reserves and settles its own dollars against its monthly cap.
Counts flush to `usage_daily` and `usage_hourly`. `costs.mode()` prices the month at list rates plus each provider's
plan and picks normal, low-cost or minimal against the budget, the forecast and spikes; a burst guard trips low-cost
mode within a minute. The mode's **effects** (cache lifetimes, refresh interval, paid extras, rooms, polling,
snapshots) are read wherever they matter and sent to the browser in `/api/v1/public/config`.

**Signed-out visitors cost almost nothing.** Every public page is prerendered at deploy and served from the CDN; its data
comes from public endpoints the CDN keeps (`s-maxage` with stale-while-revalidate); visitors read games data from the shared
`?as=guest` copy; and the one per-visitor call, "who am I?", is answered by the routing middleware when there is no session
cookie. Members' own data is never cached at the CDN.

**The public site can be switched off** (Admin › Settings › Public site, off by default). Visitors then see only the logo,
like a shop with its shutters down: the routing middleware serves `off.html` at `/` and sends every other public page
back there with a 307 (never cached, so pages return the moment it's switched on). Search engines get a closed
`robots.txt`, an empty sitemap and `noindex`. Sign-in (`/authentication/…`) and shared journal links (`/j/…`) stay
open, and approved members use everything as usual; the app applies the same rule to in-app links and to accounts not
yet approved. The middleware reads the switch from `/api/v1/public/site` (CDN-cached for 30 seconds) and remembers it
for 15, so it costs no database query and takes effect within about a minute.

**Search engines** get `/sitemap.xml` (the content pages, the community and every public explorer, following the admin's
indexing switches), a `Sitemap:` line in robots.txt, and on every page a title, description, canonical address, Open Graph
and Twitter cards and schema.org JSON-LD, from one list (`web/src/lib/seo.ts`) shared by the prerender and the app.

**Paid APIs** each have a gate, all set in Admin › Data › Paid APIs. Paid Foursquare place data
(`server/features/paidplaces.ts`) works like interlibrary loans: the first request is ordered and paid for, then stays on
the shelf for everyone. Before any call: the master switch (off by default), the feature's switch, the cost mode and a
monthly dollar cap, reserved atomically. Paid Google Places calls (`server/features/gmaps.ts`, `reservePaid()`) have the
same kind of switch (off by default), cost-mode check and monthly cap; none are made yet. Google's free ID lookups for
exact Maps links aren't paid, so they run in every cost mode, limited only by a daily count.

## 11. Security

- **Row-level security**, forced on every member table: even a bug in a query can't read another member's rows.
- **Rate limits and automatic blocks** per address and per member, escalating on repeats; Admin › Security shows and
  lifts them.
- **Origin checks** on writes; signed webhooks; keys only in the environment, shown by name only.
- **A Content-Security-Policy built from what's configured** (`server/security/csp.ts`), sent by the Routing
  Middleware on every page over a static baseline in `vercel.json`: a host is allowed only while its feature is on
  (Mapbox with `MAPBOX_PUBLIC_TOKEN`, Google with `GOOGLE_CLIENT_ID`). No wildcards, no inline scripts,
  `frame-ancestors 'none'`. A stricter successor runs report-only; reports land in Admin › Security. API responses
  get `default-src 'none'`.
- **Least exposure:** public pages show only totals; checkins, times and homes are never public, and one switch hides
  even the totals.

## 12. Deploying

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#e6f3fc", "primaryTextColor": "#0d1321", "primaryBorderColor": "#155e95", "lineColor": "#4a5262", "secondaryColor": "#e9f6ee", "tertiaryColor": "#f6f8fb", "fontFamily": "Atkinson Hyperlegible Next, system-ui, sans-serif"}}}%%
flowchart LR
  DEV["mise run check<br/>types · knip · build · docs · tests · e2e"] --> PUSH["push main"]
  PUSH --> VB["Vercel build<br/>migrate · build · snapshots"]
  VB --> PROD["internetadventurer.com"]
  PUSH -. "manual" .-> IMG["Container image (GHCR)"] -.-> K8S["Kubernetes<br/>Hetzner standby (cold) · GKE"]
```

Vercel builds from Root Directory `apps/site`, with files outside it included (the workspace, `docs/`), and deploys
every push to `main`; branches get previews. There is no CI: `mise run check` (or `ia deploy`) runs first, and
`.githooks/pre-push` refuses a push to `main` that hasn't passed it. The container path builds the same code into one image
(`deploy/Containerfile`), with a Helm chart for Kubernetes; `server/node.ts` reads `vercel.json`, so routing and
headers match, and the browser tests run through it on every change.

## 13. The admin

Admin is grouped by job (`web/src/lib/admin-nav.ts`): **Start** (Overview, Docs), **People** (Members, Developers),
**Insight** (Analytics, KPIs, Costs), **Content and data** (Content, Data, Sources), **Run** (Operations, Backups,
Security) and **Configure** (Setup, Settings). Inside Admin the sidebar opens these as sub-items, with a badge where
something waits (members asking to join, apps asking for review: `GET /api/v1/admin/queue`). A section with three or
more panels starts with an "On this page" list, panels sit at one even spacing (`.admin-stack`), and every form uses
the shared fields (`.field`, labels above). Every view links to the parts of the site it manages and to each
provider's console, and site pages show administrators where they're managed. The `ia` CLI calls the same admin API.

## 13a. Content overrides

Like a noticeboard over a printed sign: the file in the repository is the printed sign, always there; Admin › Content
pins a notice over it, and "reset to default" takes the notice down. What can be pinned:

| Group | Items | Default | Served |
|---|---|---|---|
| Site pages | Privacy, Terms, the ten Open pages (Markdown) | the built-in page | the page reads `/api/v1/public/content/page/:key`, renders and sanitises it (`web/src/components/Overridable.tsx`) |
| Email templates | approval, denial, sign-in, archive, confirm, verify, reset, SOS, overdue, newsletter confirm | `server/features/email-templates.ts` | `server/features/mailer.ts` |
| Public text files | `llms.txt`, `humans.txt`, extra `robots.txt` rules | `web/public/`; robots from `server/features/settings.ts` | the API (see below) |
| Images | logo, social preview (`og.png`), favicon, home-screen and app icons | `web/public/`; the logo is built in | the API; the logo's address is in `/api/v1/public/config` |
| Data files | rankings, mappings, curated collections (JSON) | `server/data/` | the loaders read `content.text(key)` |

- **Every save is a version.** `content_versions` (server-owned, append-only) keeps each one with who, when and why (a
  reason is required). The newest version is live; a `reset` version means "the default again"; restoring an old
  version appends a copy of it, so the history never loses anything. Any two text versions can be compared
  (`server/features/diff.ts`, a line diff with context).
- **Text in the database, images in the bucket.** Uploaded images go to the primary bucket's `content/<key>/<sha256>.<ext>`
  (content-addressed, so restoring reuses the file). Formats, pixel sizes and file sizes are checked from the bytes; SVGs
  with scripts, handlers or outside references are refused.
- **Checked before saving.** Data files must parse and keep the shape their loader reads (`server/features/content-checks.ts`,
  with the JSON line and column of a syntax error); `robots.txt` additions must be robots rules; email templates keep
  their required placeholders and use only known ones.
- **Override, else the default.** `content.current(key)` caches for 30 seconds per server (cleared on save) and returns the
  default whenever the database or the bucket can't answer, so a failure never blanks a page or a file.
- **Static files through the API.** Vercel serves a static file before any rewrite, so the overridable files in
  `web/public/` stay in the repository as defaults but leave the build (`web/vite.config.ts`), and `vercel.json` rewrites
  their paths to the API, which bundles the defaults (`includeFiles`). `server/node.ts` follows the same rewrites.
  Responses carry an ETag and short CDN lifetimes (text 5 minutes, images 10 minutes at the CDN and an hour in browsers).
- **Safe Markdown.** Pages render Markdown in the browser with marked and DOMPurify (loaded only when there is an
  override); email HTML is rendered on the server with raw HTML escaped, links limited to http(s), mailto and our own
  paths, and member values filled in after rendering, escaped, so a name can never become markup.
- **Loaders follow.** A new rankings file is loaded at the next reference refresh; new mappings are re-seeded at once;
  curated collections are reloaded under the version `o<n>` on the next sync step.

## 14. Defensible first

The site runs defensible by default. Links out, open data (credited under its license), members' own data and our
community's own rankings are always on. Every feature-first data use is a switch in Admin › Data › Feature switches, off
by default: stored Foursquare ratings, Foursquare Places discovery, web research of third-party catalogs and the
Foursquare friend graph are built and can be turned on; Google place details, copied editorial lists and AI summaries
of third-party pages are defined for later, so they land behind their switch the day they're built
(`server/features/switches.ts`). These use cases sit in Admin › Sources beside the restricted sources: one entry each,
with its own state, reason and purge, and every change goes to the same change log (`source_log`).

- **On** takes effect within the settings cache (about 30 seconds) on every server; **off** hides the data in every API
  response (a scrub backstop on `/api/v1/*`), stops fetching, and drops it from scores and best-of lists (each member
  transaction carries `ia.ratings`); **purge** needs the switch off and a typed `PURGE`.
- The public config tells the app which feature-first views to show (`features` in `/api/v1/public/config`).
- Swarm stickers are retired: their views and endpoints are gone, members keep their own in their archive, and our
  badges replace them (`server/features/badges.ts`, `server/features/progress.ts`).
- Members start private; the public page and the explorer level are separate opt-ins.
- Every outside flow, with what we keep and its terms, is one registry (`web/src/lib/dataflows.ts`) shown on `/legal`
  and `/data`.
- **Source levels (internal; never described in public copy).** Every restricted source (Walk Score, Numbeo, Atlas
  Obscura, UNESCO and WDPA records, paid city rankings, Hoodmaps…) has a level in Admin › Data › Sources, `link` by
  default:
  - `link`: a reference card only. It says the source has information for this place, deep-links to it, and shows
    when the link was last checked. This is the defensible baseline.
  - `live`: the value is fetched when the page is viewed and shown with the source's attribution and link-back,
    never stored. For sources whose terms allow display but not caching.
  - `store`: the value is cached, shown and refreshed on the source's own cadence, within its limits. For sources
    that grant us an exemption, or whose terms change.
  - **Purge** is a separate, confirmed action. Lowering a level only hides stored values, so it can be undone;
    purging deletes them.
  - There is one entry per restricted source and one per use case, so a written exemption for one never widens another.
  - Each level change records who made it, when, and the reason (for example "written exemption from <source>,
    2026-11-20, see <link>"). Public pages show whatever is on and are always written as fully defensible.
  - Stored values from `live` or `store` sources never go into the open-data dumps unless the source's licence allows
    it.

## 14a. The place reference

Every country, region (first-level subdivision), city of 100,000 or more, neighbourhood, famous street or square and notable place has a public page at
`/place/<name>-<wikidata id>`, indexed from `/places/world` (`server/features/reference.ts`, `web/src/routes/Place.tsx`). Discover
(`server/features/discover.ts`, `server/routes/discover.ts`) adds the world and continent views, the local view on every page, best-of lists,
comparing and a member's progress.

- **Claims, not columns.** Every fact is a row in `claims`: one source's statement of one property. It records the value,
  the date it describes (`as_of`), the source's record and revision, when we retrieved it and its licence. A changed
  statement supersedes the old one, which is kept with `superseded_at` and shown as "earlier values". The page shows the
  best claim per property by rank and source order, and "How we know" lists every source that states it, with a link to
  the exact record. Venue facts from the enrichment job are claims too; `place_facts` is now the display view rebuilt
  from them.
- **Sources** (`server/features/sources.ts`):
  - Wikidata (CC0) is the hub for identity, hierarchy, identifiers and counts: World Heritage sites, national parks and
    botanical gardens. Queries go to the v2 query service (`query-next.wikidata.org`, QLever; v1 ends June 2027) as plain
    SPARQL 1.1 plus the label service: no `mwapi`, query hints, `wikibase:around` or Blazegraph date maths. Points are read
    by one reader (`server/geo/wkt.ts`), since v2 writes `POINT(…)`. The world's places load in their own hourly job
    (`/api/v1/vercel/reference`, up to 300 s).
  - The World Bank (CC BY 4.0) supplies yearly statistics.
  - The final CIA World Factbook edition (public domain, pinned to the factbook.json commit, frozen) supplies geography
    and slow-changing details.
  - Rankings contribute rank, year and citation only (`server/data/rankings.json`), attached only when the place's id
    and name both match.
  - Everything else is a reference card built from identifiers, with a monthly link check. Sign-in sites are listed but
    not probed.
- **Neighbourhoods and places.** Each city also lists its neighbourhoods and notable places from Wikidata (at least 3
  sitelinks), typed through the `place_type` mapping (museum, park, skyscraper, neighbourhood…). Their pages get the
  same claims, cards and fun facts.
- **Neighbourhoods and streets** (kind `street` for streets, avenues, boulevards and squares) load per country:
  - `loadLocal` reads the city and one division down (`P131/P131?`); streets need at least 5 sitelinks. It records length, population, area,
    what each is named after and its Who's On First id.
  - `loadMichelin` reads restaurants with a Michelin star award record (stars and year only as recorded).
  - `loadAwards` reads award records with their year for the cities and everything in them.
- **Boundaries** (`place_shapes`, shared, written only by the server): Who's On First files, a dozen a tick, kept 180 days.
  - A geometry is stored only if its own source maps to a licence in the `wof_geom_licence` mapping. A share-alike source
    (OpenStreetMap) is recorded as not kept, with the reason.
  - A failed fetch is retried after a week and never drops an outline we have.
  - Overture's divisions are ODbL and are not used for outlines. Outlines are simplified (`server/geo/shape.ts`) and decide what is "in" a neighbourhood;
    without one, a radius per kind does.
- **Mappings** (`value_map`, `server/features/mapping.ts`). Every raw value a source gives us that we normalise goes
  through one table, so the same thing is spelled the same way everywhere:
  - domains: `continent` (Wikidata "Insular Oceania" → Oceania, "Eurasia" → Europe and Asia), `display_name`
    (Kingdom of the Netherlands → Netherlands), `place_id` (a ranking's or source's id → ours), `name_alias` (a name
    spelling → our place) and `place_type` (a Wikidata class → our type);
  - seeded from `server/data/mappings.json` at every refresh; an administrator's change in Admin › Sources › Mappings
    is kept and never overwritten by the seed;
  - a value no mapping covers is recorded as "needs mapping" with how often it was seen, and the raw value is kept on
    the claim (`qualifiers.raw`), so nothing is guessed and nothing is lost.
- **Fun facts** (`server/features/superlatives.ts`): neighbourhoods compare with their city's others (population, area) and
  streets by length, under the same rules. Stated only with at least 5 peers, a lead of at least 1% for "the
  most" (otherwise "tied"), and a rank of 1 to 3. They cover only properties where bigger is unambiguous, so there are
  no crime or "worst" rankings. Each shows its comparison and the runner-up. They read as sentences ("The country with
the most World Heritage sites in Europe", "2nd most visited museum in Madrid"); places compare only with the same type in
the same city, and only with at least 3 peers.
- **The world's designated places** (`server/features/world.ts`): UNESCO in full, park systems, trails and scenic routes.
  - Each designated place is a page (`places`, kind `place`, no parent unless another loader placed it) with claims, and a row per designation in
    `designations` (shared, written only by the server): kind, category or system, countries, centre, match radius, extra points.
  - Landing pages, fun-fact counts and members' progress read that table.
  - Classes and designation items are found by English label through the mappings.
  - OpenStreetMap route geometry is never stored: only relation ids and a distance tag.
- **Refresh**, a slice per scheduler tick:
  - countries and regions weekly;
  - cities 25 countries at a time, monthly each;
  - neighbourhoods, streets, Michelin stars and awards for up to 10 countries whose cities are loaded, monthly each. A country
    the deadline cuts short is retried; a failing one waits 3 hours;
  - outlines, a dozen a tick;
  - the world's designated places: classes weekly, UNESCO designations and trails monthly, park systems 15 countries at a time, trail lengths daily;
  - counts and World Bank monthly;
  - the Factbook once, and again when `FACTBOOK_FIELDS` grows;
  - rankings daily;
  - then link checks and contributor counts.
  Admin › Sources › Refresh runs a slice on demand.
- **Members** suggest tips, "known for" and the best time to visit, optionally with a source link. These are stored as
  pending community claims (CC0) and shown once an administrator approves them in Admin › Sources.
- **Contributors** (`server/features/contributors.ts`): members link OpenStreetMap and Wikimedia accounts through each
  project's own OAuth (`OSM_CLIENT_*`, `WIKIMEDIA_CLIENT_*`; registered with `disableSignUp`, so they can never create an
  account). We read only the public username and edit count. The count at linking is the baseline, so "since joining"
  measures what members added while part of the community. Badges come from real edits. `/open/impact` shows totals
  for everyone and a leaderboard of public members.
- **Strava** (`server/features/strava.ts`): members link Strava the same way (`STRAVA_CLIENT_*`, `disableSignUp`; the
  provider is only registered when both are set, and Account hides the option otherwise). The authorize, token and API
  addresses are settings (`services.strava_oauth`, `services.strava_api`), so `POST /api/v1/strava/link` asks Better
  Auth for the link request and sends it to the configured authorize address. Each linked account is one import
  (`st_<athlete>_<id>`): a sync reads activities oldest first and each one's GPS stream into numbered batches, tokens are
  refreshed (and stored encrypted) when they expire, and unlinking removes the import (hidden at once, purged nightly).
- **The place guide** (`server/features/guide.ts`, `/place/<slug>/guide`, `GET /api/v1/public/place/:slug/guide`): the
  research's authorities for a place in the order a newcomer needs them (moving, home and utilities, property, taxes,
  business…), with the key facts and what's still missing.
- **The street lookup** (`server/features/street.ts`, `/places/street`, `POST /api/v1/public/street`): a US address is
  geocoded by the Census Geocoder, matched to our state and city guides, and each provider is asked about the point.
  Nothing is stored or logged: the address comes in a POST body and the answer is `no-store`.
- **Contributing** (`server/features/contribute.ts`, `/open/contribute`, `/open/solutions`): members say what they know
  (`/api/v1/me/expertise`) and suggest who handles what for a guide, with the official page
  (`POST /api/v1/places/:id/guide-suggest`). An editor reviews each one; accepted ones export for the data repository
  (`GET /api/v1/admin/opendata/guide-export`). See [Contributing](contributing.md).

### Our own research

Beside the open sources, the reference carries our own research. It is an open data repository
(internetadventurer/data: criteria, researched values, profiles, the visa relation and the authorities archive), built
into a release that each deploy bundles. Its values become claims with source `research`, so they sit on place pages
beside Wikidata and the World Bank, with the same history. The rankings, best places to move to, the licences pages and
each place's canonical record (the atlas) are computed from all of it. See [Open place research](open-data.md).

## 14b. Circles

Our own social graph (`server/features/circles.ts`, spec in [Circles](specs/circles.md); the interface, with one
audience model shared by check-ins, circles, federation and the privacy center, in
[the frontend spec](specs/frontend-social.md)). Tables `circles`,
`circle_members`, `connections` and `invite_links` are server-owned: RLS is on with no member policy, so only the
server touches them, and every call checks both people (connected, approved, the circle is the caller's own).

- **What a connection sees** is computed per request: the widest grant among the owner's circles that hold the viewer,
  read under the owner's own row security (`withMember`), with exact places filtered by their privacy zones.
- **Foursquare stays optional.** Suggestions read the member's synced friend list only while
  `features.fsq_friend_graph` is on; while off, the sync stops reading friend lists, and its purge deletes them.
  Connections keep `via` as provenance only.
- **Invite links** store a SHA-256 of the token; a use is counted atomically before connecting.
- **Federation** is Fedify mounted ahead of sessions (`/.well-known/webfinger`, `/ap/*`). Signing keys (RSA and
  Ed25519) are generated per member on first use, private halves sealed with AES-256-GCM under a key derived from
  `BETTER_AUTH_SECRET`; Fedify's cache lives in `fed_kv`. Delivery is direct (no queue), within the request.

## 15. The end-state architecture

Where the platform is going (see [Vision and roadmap](vision.md) and the specs), designed so each phase lands without a
rewrite:

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#e6f3fc", "primaryTextColor": "#0d1321", "primaryBorderColor": "#155e95", "lineColor": "#4a5262", "secondaryColor": "#e9f6ee", "tertiaryColor": "#f6f8fb", "fontFamily": "Atkinson Hyperlegible Next, system-ui, sans-serif"}}}%%
flowchart LR
  subgraph clients["Clients"]
    WEB["Web (SolidJS)"]
    MOB["iOS and Android · Expo"]
    WATCH["watchOS · Wear OS"]
    MAC["Mac ops app · SwiftUI + MLX"]
  end
  subgraph api["API (Hono)"]
    PUB["Public API · open data"]
    MEM["Member API"]
    AP["ActivityPub<br/>actors · inbox · outbox"]
    ADM["Admin API"]
  end
  subgraph store["Data"]
    LOC[("Location layer<br/>PostGIS points · stays")]
    RES[("Resolved places<br/>open place index")]
    KNOW[("Knowledge<br/>designations · lists · sources")]
    COMM[("Community aggregates<br/>opt-in · min group size")]
  end
  IDX[("Open place index<br/>FSQ OS · Overture · OSM · Wikidata<br/>Parquet in R2")]
  ARCH[("Open archive<br/>monthly · one layer per license")]
  MOB & WATCH --> MEM
  WEB --> PUB & MEM
  MAC --> ADM
  MEM --> LOC & RES & KNOW & COMM
  AP <--> MEM
  RES --> IDX
  IDX --> ARCH
  PUB --> ARCH
```

- **Location layer:** raw points, stays and trips from every import (and later our apps), private per member, with
  provenance on every visit and privacy zones; feature parity with Dawarich. The member's map (`/location`) reads the
  points function (`api/v1/points.ts`, DuckDB): history, heat, days, fog-of-war `cells` and the countries and cities
  in `places` (placed offline by `server/geo/where.ts`), with privacy zones applied in the query before anything is
  aggregated. Areas (`location_areas`) count visits in Postgres. Records held out of community counts (impossible
  travel, mass check-ins) are listed in `held_out`; published stats are computed with them left out
  (`server/features/trust.ts`), and nothing is deleted.
- **Resolved places:** each stay matched to our own open place index (Foursquare OS Places, Overture, OpenStreetMap,
  Wikidata, conflated in Parquet in our bucket) with a confidence, a reason and the member's override.
- **Knowledge:** parks, trails, UNESCO, awards and lists, every fact with its source, license and retrieval date.
- **Community:** opted-in aggregates only, above a minimum group size: levels, seasons, bests, leaderboards.
- **Social and federation:** circles with precision levels; our own check-ins as ActivityPub `Arrive` activities on
  `Place` objects; safety (last seen, Check In, SOS).
- **Clients:** the web app; the iPhone and Android app (Expo and React Native, `apps/mobile/`, an ordinary client of the
  public API: sign in, check in, check-ins); watch apps last; a Mac ops app beside the web admin that runs AI and heavy
  processing locally on MLX.
- **AI:** Claude for trip research under a monthly cap (Admin › Settings › AI), every answer citing open sources; jobs
  move to the Mac ops app when it runs.
- **Cost target:** up to $100 a month for providers and compute; nothing is spent on data or licenses. Storage for the
  open place index beyond R2's free tier is the main new cost.
- **Reset:** after phase 1 ships, production starts fresh: one squashed baseline migration and a re-import.
