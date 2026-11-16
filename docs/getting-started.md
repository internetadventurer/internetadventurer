# Getting started

Two audiences: **explorers** using the site, and **developers** running it. Both are free.

## For explorers

1. Go to [internetadventurer.com](https://internetadventurer.com) and tap **Sign in with Foursquare**. You'll be asked to
   let the app read your Foursquare and Swarm history; it never posts unless you turn that on.
2. The beta is invite-gated: the administrator approves new accounts, usually within a day. You'll get an email.
3. Your history downloads in the background. A few thousand checkins take minutes; tens of thousands, an hour or two.
   The sidebar shows progress; you can browse while it runs.
4. Find your way around with the five hubs (on phones, the bar at the bottom):
   - **Home**: your atlas at a glance, and where to jump back in.
   - **Map & places**: the explore map, best of, atlas, wonders, tastes, next journeys, lists, checkins.
   - **Story & stats**: your story, trips, passport, year in review, time machine, habits, friends.
   - **Play**: games, bingo and quests, labs.
   - **Community**: explorers, leaderboards, features.
   Press **⌘K** (or **/**) anywhere to search places, neighborhoods, landmarks, explorers, lists and pages.
5. In **Account** you can download everything (CSV, JSON, KML, a photo ZIP, a full archive and a PDF of your life on
   Foursquare), save an offline copy on your device, make your explorer page public, or delete your account.

## For developers

**Prerequisites:** Node 24+ (we run 26), Postgres 16+ locally (or a Neon branch), `uv` for the Python scripts.

```sh
git clone <repo> && cd ti-repo
npm ci && (cd web && npm ci)
cp .env.example .env                    # fill in DATABASE_URL and the Foursquare app credentials
npm run db:migrate                      # applies drizzle/*.sql
npm run dev                             # API on :8000, web on :5173 (proxied)
```

**Tests.** Everything runs against a real Postgres and a fake Foursquare / S3 / mail server (`tests/fake-foursquare.ts`):

```sh
npx tsc --noEmit -p . && (cd web && npx tsc --noEmit -p .)   # types
npx vitest run                                                 # server: features, scenarios, security
(cd web && npm run build) && PW_CHANNEL=chrome npx playwright test   # the whole app in a browser
npx tsx scripts/check-links.ts                                 # outside links (needs internet)
npm run unused && npm run unused:prod                          # dead code: files, exports, dependencies (knip)
```

Unused imports and variables fail type-checking (`noUnusedLocals`), so dead code can't pile up. Deploy only when the
server suite, the browser suite and both scans pass.

**Deploying.** Pushing to `main` deploys to production on Vercel. The build runs migrations, builds the web app, then
`scripts/snapshot.ts` writes the public JSON snapshots and prerendered pages. Previews deploy from branches.

**Where to change things.** Navigation: `web/src/lib/hubs.ts`. A new API: a route in `server/routes/` calling a
module in `server/features/`. A new table: `server/db/schema.ts`, then `npx drizzle-kit generate --name <what>`
(member tables need RLS: copy an existing one; shared tables that member sync steps write need grants for `ia_member`,
added with `--custom`). Migrations start from `drizzle/0000_baseline.sql` (the schema up to Nov 2026, squashed); never
edit a migration that has shipped. Costs: `server/features/costs.ts` and `docs/forecast.py`. Anything that calls a paid
API goes through a gate like `server/features/paidplaces.ts` (switch, cap, fetch once and store).

Read next: [architecture.md](architecture.md), [operations.md](operations.md), [troubleshooting.md](troubleshooting.md),
and the feature specs in [specs/](specs/).
