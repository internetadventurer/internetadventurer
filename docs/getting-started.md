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

**Set up a Mac (or Linux box) from scratch.** Our developer machines come from
[operations-bootstrap](https://github.com/dustinwhittle/operations-bootstrap), which hands off to
[operations](https://github.com/dustinwhittle/operations) (chezmoi + Ansible, hardened): Homebrew, mise, the node and
python stacks, git, gh and the rest. Run its one-liner with `--role developer`, pointed at **internetadventurer-operations** (our organisation layer on the shared core), then:

```sh
w project add https://github.com/dustinwhittle/internetadventurer.com   # clones to ~/code, trusts mise.toml, installs tools, runs setup
cd ~/code/internetadventurer.com          # Node 26, Python 3.14, uv, Vercel CLI, gh; npm deps; Playwright's Chromium
direnv allow                            # dev settings from the vault ("internetadventurer dev env"), in memory; or cp .env.example .env
npm run db:migrate                      # applies drizzle/*.sql
mise run dev                            # API on :8000, web on :5173 (proxied)
```

Without the bootstrap: Node 26 (`.node-version`), Postgres 16+ locally (or a Neon branch) and `uv` are all you need.

**Tests.** Everything runs against a real Postgres and a fake Foursquare / S3 / mail server (`tests/fake-foursquare.ts`):

```sh
npx tsc --noEmit -p . && (cd web && npx tsc --noEmit -p .)   # types
npx vitest run                                                 # server: features, scenarios, security
(cd web && npm run build) && PW_CHANNEL=chrome npx playwright test   # the whole app in a browser
npx tsx scripts/check-links.ts                                 # outside links (needs internet)
npm run unused && npm run unused:prod                          # dead code: files, exports, dependencies (knip)
```

Unused imports and variables fail type-checking (`noUnusedLocals`), so dead code can't pile up. `ia check` (or
`mise run check`) runs every one of these in order and stops at the first failure.

**Deploying.** `ia deploy` runs `ia check`, then pushes `main`; nothing ships unless everything passes. Pushing to
`main` deploys to production on Vercel (https://internetadventurer.com; the Vercel host is
https://internetadventurer-com.vercel.app). The build runs migrations, builds the web app, then
`scripts/snapshot.ts` writes the public JSON snapshots and prerendered pages. Previews deploy from branches.

**Where to change things.** Navigation: `web/src/lib/hubs.ts`. A new API: a route in `server/routes/` calling a
module in `server/features/`. A new table: `server/db/schema.ts`, then `npx drizzle-kit generate --name <what>`
(member tables need RLS: copy an existing one; shared tables that member sync steps write need grants for `ia_member`,
added with `--custom`). Migrations start from `drizzle/0000_baseline.sql` (the schema up to Nov 2026, squashed); never
edit a migration that has shipped. Costs: `server/features/costs.ts` (the cost models live in internetadventurer-operations, `ia/docs/models/`). Anything that calls a paid
API goes through a gate like `server/features/paidplaces.ts` (switch, cap, fetch once and store).

**Operating it: `ia`.** The command line for everything an administrator does: `ia status`, `ia costs`,
`ia costs mode low`, `ia data`, `ia data refresh tiles`, `ia members pending`, `ia approve <id>`, `ia backup start`,
`ia offline`. It calls the live admin API with a personal ops token (Admin › Operations › Ops tokens; `ia login` keeps
it in the macOS keychain). When the app itself is down, `ia --direct …` runs the same routes in-process against
`DATABASE_URL` (`vercel env pull .env.production` first). `ia help` lists everything; `npm link` puts `ia` on your PATH.

**Naming.** Internet Adventurer is the name people read; *Travel Insights* is only the tagline under the logo.
`internetadventurer` is the clean name (packages, files, user agent), `ia` the short form and the prefix for our own
identifiers (`IA_*` settings, `ia_*` cookies, `X-IA-*` headers, `ia/` storage keys, the `ia` CLI and git remote).
Hosts: internetadventurer.com (production), internetadventurer-com.vercel.app (Vercel). The constants live in
`BRAND` in `server/env.ts`.

Read next: [architecture.md](architecture.md), the [operations guide](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/operations.md), [troubleshooting.md](troubleshooting.md),
and the feature specs in [specs/](specs/).
