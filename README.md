# Internet Adventurer

*Travel Insights*

<img src="web/public/favicon.svg" width="56" alt="Internet Adventurer" />

Live at **[internetadventurer.com](https://internetadventurer.com)** · by Dustin Whittle · strictly non-commercial ·
[Terms of Use](https://internetadventurer.com/terms-of-use) · [Privacy Policy](https://internetadventurer.com/privacy-policy) ·
[Foursquare terms](COMPLIANCE.md) · configuration: [.env.example](.env.example)

Personal travel insights from your own Foursquare / Swarm history: a world atlas of where you've been, checkin
explorer, best-of places, saved places still to visit, and a community of explorers. Members sign in with
Foursquare; the first account to sign in is the administrator (it can't be deleted; `OWNER_EMAIL` can name another
administrator) and approves everyone else (beta).

## How it works

* **Hosting:** Vercel Pro (`iad1`). The SPA is served from `web/dist`; the API is a Hono app on Vercel Functions
  (`api/index.ts`, Fluid compute); background work runs on Vercel Queues (`api/v1/vercel/queue.ts`).
* **Database:** Neon Postgres through Drizzle (`server/db/schema.ts`, migrations in `drizzle/`, applied on every
  build). Shared tables hold accounts (Better Auth) and public community stats; members' data lives in shared tables
  keyed by `user_id` with forced row-level security. Every member query runs through `withMember()`, which sets role
  `ia_member` and `app.user_id` for the transaction, so it can only see and write that member's rows. Boundaries are
  public data, built once per country and shared by everyone.
* **Sign-in:** Better Auth with Foursquare as the only provider: `/authentication/login` → `/api/authentication/foursquare`
  → Foursquare → `/api/v1/integrations/swarm/callback`. New checkins arrive in real time via Foursquare push at
  `/api/v1/integrations/swarm/webhook` (verified with `FOURSQUARE_WEBHOOK_SECRET`), are stored at once and wake that member's sync. Sessions live in Postgres; Foursquare tokens are encrypted at rest.
* **Profiles:** managed with Better Auth's own endpoints (`/api/authentication/*`): `update-user` (display name, home city,
  public profile, writes consent; validated, server-only fields refused), `change-email` (a link to the new address
  confirms it), `list-sessions` / `revoke-session` / `revoke-other-sessions`, and `delete-user` (needs a sign-in
  from the last day; never the administrator). Name and home city come from Foursquare at first sign-in and are the
  member's to edit after that. Approval uses Better Auth's admin plugin: the role is `admin`, `member` or `pending`,
  and declining bans the account with the reason (its sessions end and sign-in shows why).
* **Sync:** a `sync-member` queue message runs one budgeted pass over the member's task list (`server/sync/engine.ts`)
  and schedules the next one for when work is due; Vercel retries a failed delivery. A cron every 30 minutes
  (`/api/v1/vercel/cron/schedule`, guarded by `CRON_SECRET`) wakes members whose sync is due or quiet. The task list, rate-limit
  windows and progress live in Postgres; rate limits re-queue tasks instead of sleeping (90% of each hourly limit).
  A lease in the member's rows keeps overlapping deliveries (retries, a push arriving mid-pass) from running two
  passes at once. Each rate-limit check is one query over the rolling hour; call records are kept for a day.
* **Sync status:** members see a plain view on Account: progress, totals, whether they're up to date or waiting on
  Foursquare (and until when), when their last checkin arrived in real time, and the last error if a step failed.
  The administrator gets **Operations** on the Admin page: every member's queue, due work, calls in the last hour
  and day, limited groups and last push, and per member a drill-down with tasks by stage, failed and upcoming tasks,
  every rate-limit window (used / budget / Foursquare's own count), 24 hours of calls by group and outcome, the last
  60 calls, snapshot and data versions, the pass lease and the last error.
* **Caching:** dashboards read snapshots the sync refreshes at most hourly and when a run finishes; data views answer
  conditional GETs (ETag from the member's data version and last pass, `304` when nothing changed, revalidated after
  every pass and every real-time push); community pages use Vercel Runtime Cache (tagged, cleared when a member's
  stats change) and CDN `s-maxage` headers.
* **Email:** beta approvals and denials (with the reason) and email-change confirmations through Resend.
* **Performance metrics:** Vercel Speed Insights (cookieless), skipped for Do Not Track / Global Privacy Control.

## API layout

* `/api/authentication/*`: sign-in and Better Auth (`/foursquare` starts sign-in, `/done` lands after it).
* `/api/v1/integrations/swarm/callback` and `/webhook`: registered with Foursquare (OAuth redirect URI, push URL).
* `/api/v1/vercel/cron/schedule` (Vercel Cron) and `/api/v1/vercel/queue` (Vercel Queues consumer).
* `/api/v1/*`: the app's own API (session, member data, sync, account export, community, public, admin).
* The login page is `/authentication/login`; downloads keep file-like URLs (`/checkins/export.csv` …).

## Members

* **Account:** sync progress, *Sync now* / *Re-sync everything* (re-fetches all history; data stays in place),
  display name and home city, email (changed with a confirmation link), signed-in devices (sign out any or all
  others), public or private profile, export everything as a ZIP (every table as JSON Lines including the raw Foursquare
  responses, summary stats, GeoJSON + KML of checkins and saved places), delete account and data.
* **Writes to Foursquare** only with *Save & publish on my Foursquare account* on (off by default): best-of places
  are added to Saved, and best-of lists are published only for what the member picks (Best of the World, Best of my
  saved places, or a country with its region and province lists). Turning it off parks everything queued at once.
* **Admin** (can't be deleted): approve or deny sign-ups, Operations (above), and *Manage* any member's sync and
  lists (publishing still needs that member's consent).

## Trips and journals (private)

`trips.py` infers each member's trips from their checkins. Nearby cities group into areas around their busiest city
(within 150 km). Home is, month by month, the area with the most distinct checkin days in the surrounding five months,
so moves are picked up and long trips aren't mistaken for home. A trip is a run of checkins more than 80 km from home,
ending at the first checkin back home or after 4 days without checkins. All three thresholds are adjustable per member. Checkins to a
whole country or state ("United States", "Florida") are ignored when the checkin before was in the same country, so
they never start or split a trip.
Members can rename, hide, merge and split trips (edits survive recomputes), download a trip or all trips as KML, and
read each trip as a day-by-day journal with their shouts, the people they tagged and their photos. A journal can be
shared at an unlisted link (first names only, never home). Public profiles show only trips and days away per year.
Photo history downloads (per trip, per year) stream the member's own photos from Foursquare through the app and are
zipped in the browser; nothing is stored. *Delete all best-of lists & recreate* removes the app's lists from the
member's account and republishes their selection.

## What a sync does

1. Profile, category taxonomy, new checkins (incremental; or the whole history on a re-sync), and collections:
   friends, tips, mayorships, the photo library and Swarm trips. People on checkins (with you, likes, comments) are
   indexed into `checkin_people` for the Friends view.
2. Lists: saves and likes first, then lists you follow, then your own. A list whose item count hasn't changed is
   skipped (full re-read weekly, or with **Re-index lists**; sign-in re-checks at most twice a day).
3. Boundaries for every country you've been to, so each place gets its region and province.
4. Discovery (monthly): Places search sorted by rating around your saved hotspots, recent travel, the community's
   cities and home. Paid (Pro) searches are off by default; when allowed in Admin › Places, each city is searched once
   ever and shared by every member, within a monthly dollar cap (default $40).
5. Favorites score for every place, then (with writes on) saves and best-of lists on Foursquare.

Place details (rating, price, stats) are paid lookups, off unless Admin › Settings › Foursquare turns them on. Each lookup
uses the member's own token first, then the Places API service key (`FOURSQUARE_PLACES_API_KEY`) in its own `places` window.

## Favorites score and best places

Ratings only come from paid lookups, so places are ranked by a **favorites score**: +2 for each list you follow that
features the place (up to 5), +0.5 per list you created (up to 4), +3 if you liked it, up to +4 for a top discovery
rank, up to +3 for repeat visits, plus log₁₀ of Foursquare visitors and a bonus when a rating is known. Saves don't
count (the app auto-saves best places). **Best** = a rating of ★8.8+ (8+ ratings) or a score of 5+; **top** = 7+.
Approved members' favorites are pooled (aggregates only) into the community's best places.

* **Best of <Country>**: every best place, ranked by score. More than 200 places splits by region (**Best of United
  States, California**), then by province / county; overflow continues as ", 2". Splits are sticky, and existing
  lists are renamed and re-filled rather than recreated, so their URLs survive restructuring.
* **Best of the World**: the 200 best-scoring places anywhere.
* **Best of My Saved Places**: your saved / liked top places.

## States, regions and provinces

Foursquare's `state` text is inconsistent ("CA" vs "California", "Changwat Satun", blanks). Every place's state is
re-derived from its coordinates (nearest GeoNames place in the same country gives the English admin-1 name); the
original text stays in `venues.state_raw`. The Atlas goes Macro-region → Region → Province / county using
[geoBoundaries](https://www.geoboundaries.org) gbOpen (CC BY 4.0), with OpenStreetMap (Nominatim, ODbL) region
polygons where geoBoundaries has none; countries without either roll up with regions from place addresses.
Bundled data: `server/data/` (GeoNames, CC BY 4.0, rebuilt by `scripts/refresh_admin1.py`; world map: Natural
Earth via world-atlas).

## Development

New machine: [operations-bootstrap](https://github.com/dustinwhittle/operations-bootstrap) `--role developer`, then
`mise install && mise run setup` here ([docs/getting-started.md](docs/getting-started.md#for-developers)).

```bash
npm ci && (cd web && npm ci && npm run build)
cp .env.example .env              # Foursquare app id/secret; register http://localhost:8000/api/v1/integrations/swarm/callback
export DATABASE_URL=postgresql://postgres@localhost:5432/ia_dev   # any Postgres 16+
npm run db:migrate
npm run dev                       # site on http://localhost:8000 (Vite), API on :8001; queue runs in-process
cd web && npm run dev             # Vite on :5173 with hot reload, proxying the API on :8000
```

Schema changes: edit `server/db/schema.ts`, then `npm run db:generate` (new migration in `drizzle/`).

Operations: `ia` (`npx ia help`): status, costs and low-cost mode, data freshness and refreshes, members, backups,
offline mode, `ia check` and `ia deploy`.

## Tests

```bash
npm test                          # Vitest: API, sync engine, trips and data endpoints against a fake Foursquare (needs Postgres)
npx playwright install chromium
npm run e2e                       # Playwright: 22 browser journeys (needs web/dist): fake Foursquare + captured email
BASE_URL=https://internetadventurer.com npm run e2e   # read-only production smoke (@smoke)
```

`TEST_DATABASE_URL` / `E2E_DATABASE_URL` pick the test databases (default `postgresql://postgres@localhost:5433/…`).
GitHub Actions (`.github/workflows/ci.yml`) runs typechecks, Vitest and the browser suite against a Postgres service
(traces uploaded on failure) on every push and PR, then the smoke suite against production after a push to `main`.

## Stack

TypeScript · Node 26 · Hono · Drizzle ORM · Neon Postgres · Better Auth · Vercel Functions, Queues, Cron and Runtime
Cache · Resend · Turf · Vitest · Playwright.
Frontend: SolidJS 2 · TanStack Router / Query / Table · Tailwind 4 · MapLibre GL · Chart.js · Vite · TypeScript.

## Privacy

Nothing personal is committed: OAuth tokens and secrets never reach logs, and production secrets live only in Vercel.
