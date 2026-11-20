<img src="docs/assets/banner-readme.svg" alt="Internet Adventurer: Everywhere you've been. Everything worth seeing. Free and open." width="100%" />

<p align="center">
  <a href="https://internetadventurer.com"><b>internetadventurer.com</b></a> ·
  <a href="docs/README.md">Docs</a> ·
  <a href="docs/vision.md">Vision</a> ·
  <a href="docs/development.md">Development</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="https://internetadventurer.com/built-with">Built with</a> ·
  <a href="https://internetadventurer.com/privacy-policy">Privacy</a> ·
  <a href="https://internetadventurer.com/terms-of-use">Terms</a>
</p>

Internet Adventurer is a free, open-data home for your location history, going open source with its first public release. Today it turns years of
check-ins, visits, GPS trails and photos, imported from the apps and devices you've used, into a world atlas, trips
with journals, best-of lists, a story of your travels, games built from real places, and a complete archive you can
take anywhere. Every source is just an import: check-in apps, Google Timeline, GPX, KML and GeoJSON files, Strava,
photo libraries, and the platform's own API. Open data (OpenStreetMap, Wikidata, Overture, Foursquare Open Source
Places and more) describes the places. Members create an account with their email; the first account becomes the
administrator and approves everyone else (the site is in beta). It is a free, strictly non-commercial
project by Dustin Whittle.

Where it's going: every import in one timeline, place pages from the globe to the street, circles for friends and family,
our own check-ins over ActivityPub, open data given back as an API, and iOS, Android, watch and Mac ops apps. See
[Vision and roadmap](docs/vision.md).

> [!NOTE]
> *Travel Insights* is the tagline, not the name. **Internet Adventurer** is what people read, `internetadventurer` is
> the clean name (packages, files, buckets), and `ia` is the short form and prefix (`ia` CLI, `IA_*`, `ia_*` cookies,
> `X-IA-*` headers).

## Contents

- [Quick start](#quick-start) · [macOS](#macos) · [Ubuntu](#ubuntu) · [A managed machine](#a-managed-machine)
- [Everyday commands](#everyday-commands)
- [What's in the repository](#whats-in-the-repository)
- [How it fits together](#how-it-fits-together)
- [Configuration](#configuration)
- [Quality gates](#quality-gates)
- [Deploying](#deploying)
- [Operating it](#operating-it)
- [Documentation](#documentation)

## Quick start

One line, from nothing to a running site (the repository is private, so the GitHub CLI signs you in):

```sh
gh repo clone dustinwhittle/internetadventurer.com && cd internetadventurer.com && ./scripts/setup.sh
```

[`scripts/setup.sh`](scripts/setup.sh) installs everything, and is safe to run again at any time:

| Step | What happens |
|---|---|
| System | git, gh and a container runtime (OrbStack on macOS, Docker Engine on Ubuntu), then [mise](https://mise.jdx.dev) |
| Toolchain | exactly what [`mise.toml`](mise.toml) pins: Node 26, Python 3.14, uv, the Vercel and GitHub CLIs |
| Packages | npm packages for the server and the web app, and Playwright's Chromium for the browser tests |
| Services | in containers ([`compose.yaml`](compose.yaml)): Postgres 18, and MinIO as the S3 store with both buckets |
| Settings | a `.env` with fresh local secrets (kept if one exists), then the database migrations |

Then add your Foursquare app's client id and secret to `.env`
([developer console](https://foursquare.com/developers/home); redirect URI
`http://localhost:8000/api/v1/integrations/swarm/callback`) and start it:

```sh
mise run dev        # http://localhost:8000, with hot reload
```

Options: `--check` prints what it would do, `--no-system` skips installing system packages, `--no-browser` skips
Playwright, and `--no-services` uses your own Postgres (set `DATABASE_URL` first, for example a Neon branch).

### macOS

Works on Apple silicon and Intel, macOS 15 or later. The script installs [Homebrew](https://brew.sh) if it's missing,
then `git`, `gh`, `mise` and [OrbStack](https://orbstack.dev) (Docker Desktop works too; start either before running
the script). Nothing else is installed system-wide: Node, Python and the rest live under mise.

```sh
xcode-select --install          # once, if git isn't there yet
brew install gh && gh auth login
gh repo clone dustinwhittle/internetadventurer.com && cd internetadventurer.com && ./scripts/setup.sh
```

### Ubuntu

Ubuntu 24.04 LTS or later (Debian 13 works the same). The script uses `apt` for `git`, `gh`, build tools and Docker
Engine (`docker.io`, `docker-compose-v2`), installs mise in `~/.local/bin`, and installs Playwright's system libraries.

```sh
sudo apt update && sudo apt install -y gh && gh auth login
gh repo clone dustinwhittle/internetadventurer.com && cd internetadventurer.com && ./scripts/setup.sh
```

The first run adds you to the `docker` group. If it asks, log out and back in (or run `newgrp docker`) and run the
script again: it carries on where it stopped.

### A managed machine

For a fully set-up, hardened developer machine (dotfiles, the vault, every stack), use the operations bootstrap
instead. It installs mise and the toolchains, and `w project add` clones this repository and runs its setup:

```sh
# the operations-bootstrap one-liner with --role developer, pointed at internetadventurer-operations, then:
w project add https://github.com/dustinwhittle/internetadventurer.com
cd ~/code/internetadventurer.com && direnv allow     # dev keys from the vault, in memory only
./scripts/setup.sh --no-system                        # containers, .env and the database
```

See [operations-bootstrap](https://github.com/dustinwhittle/operations-bootstrap) and
[internetadventurer-operations](https://github.com/dustinwhittle/internetadventurer-operations).

## Everyday commands

| Command | What it does |
|---|---|
| `mise run dev` | the site on `http://localhost:8000` (Vite, hot reload) with the API behind it; background work runs in-process |
| `mise run check` | every check that gates a deploy, in order, stopping at the first failure (`ia check`) |
| `docker compose up -d --wait` | start Postgres and the S3 store (setup does this; `docker compose down` stops them) |
| `docker compose --profile app up --build` | the production container image on `http://localhost:3000` |
| `npm test` | the server tests (Vitest) against Postgres and fake Foursquare, S3 and mail |
| `(cd web && npm run build) && npm run e2e` | the browser tests (Playwright): 49 journeys through the whole app |
| `npm run db:generate` | a new migration from changes to `server/db/schema.ts` |
| `npm run db:migrate` | apply migrations to `DATABASE_URL` |
| `npm run unused` | knip: unused files, exports and dependencies (fails the build) |
| `npx tsx scripts/docs.ts` | redraw the docs' banners; `--check` finds missing banners and broken links |
| `npm start` | the self-hosted server (`server/node.ts`) on `:3000`, as a container runs it |
| `npx ia help` | the operations CLI (below) |

## What's in the repository

```text
internetadventurer.com/
├── web/                  the app: SolidJS 2, TanStack Router and Query, Tailwind 4, MapLibre
│   ├── src/routes/       one file per page (Atlas, Trips, Story, Games, Admin, …)
│   ├── src/components/   shared UI (maps, charts, the sidebar, links, error boundaries)
│   ├── src/lib/          the API client, navigation (hubs.ts, admin-nav.ts), third-party links, the basemap
│   └── public/           icons, the service worker, the topo pattern
├── server/               the API: Hono on Node 26
│   ├── app.ts            middleware (request ids, settings, cost meter, sessions, offline mode) and routes
│   ├── routes/           thin HTTP handlers
│   ├── features/         the logic, one module per area (trips, atlas, archive, storage, costs, offline, search…)
│   ├── sync/             the Foursquare sync engine (budgeted passes, rate limits, the queue)
│   ├── db/               Drizzle schema, the client, withMember() row security, migrations runner
│   ├── security/         the Content-Security-Policy builder
│   ├── config.ts         every setting: defaults, validation, where each value lives
│   ├── errors.ts         specific, safe error responses (RFC 9457 problem details)
│   ├── node.ts           the self-hosted server (containers, Kubernetes)
│   └── data/             bundled datasets (admin-1 regions, countries, collections)
├── api/                  Vercel Function entry points (the API, the queue consumer)
├── middleware.ts         Vercel Routing Middleware: the computed security policy on every page
├── bin/ia.ts             the ia operations CLI
├── drizzle/              SQL migrations (0000 is the squashed baseline)
├── tests/                Vitest: features, scenarios and security, against fakes (tests/fake-foursquare.ts)
├── e2e/                  Playwright journeys and the read-only production smoke test
├── scripts/              setup.sh, deploy-time snapshots, the docs' banners, link audit, admin-1 refresh
├── deploy/               the container image and the Helm chart (the private-cloud path)
├── docs/                 every guide (start at docs/README.md); docs/assets holds the banners
├── compose.yaml          local services in containers (Postgres 18, MinIO)
├── vercel.json           routing, headers, cron and functions; also read by the self-hosted server
└── mise.toml             the toolchain and task shortcuts
```

The infrastructure as code (R2, Vercel, GitHub, DNS), the monthly data jobs, the operations guide and the runbook
live in [internetadventurer-operations](https://github.com/dustinwhittle/internetadventurer-operations).

## How it fits together

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#EEEDFF", "primaryTextColor": "#0B0B1A", "primaryBorderColor": "#5B4BFF", "lineColor": "#5A5B70", "secondaryColor": "#E3F8F2", "tertiaryColor": "#F5F5FA", "fontFamily": "Inter, system-ui, sans-serif"}}}%%
flowchart LR
  B["Browser<br/>SolidJS app · service worker"] -->|pages, snapshots| CDN["Vercel CDN"]
  B -->|/api/v1| F["Vercel Functions<br/>Hono · Node 26"]
  F --> PG[("Neon Postgres<br/>row-level security")]
  F --> R2[("R2: internetadventurer<br/>media · cache · tiles")]
  F --> BK[("R2: internetadventurer-backup<br/>backups")]
  F <-->|OAuth · API · push| FSQ["Foursquare"]
  CRON["Vercel Cron · 30 min"] --> F
  Q["Vercel Queues · sync"] --> F
```

The browser talks to one origin. The API reads each member's rows under row-level security, keeps media, the offline
cache and map tiles in one bucket and backups in another, and syncs each member's history from Foursquare in small,
resumable passes. Every 30 minutes the scheduler runs everything else: backups, refreshes, the cost guard and storage
moves. The full picture, with the reasons behind it, is in [docs/architecture.md](docs/architecture.md).

**Stack:** TypeScript 7 · Node 26 · Hono · Drizzle · Neon Postgres · Better Auth · Vercel Functions, Queues, Cron and
Routing Middleware · Cloudflare R2 · Resend · SolidJS 2 · TanStack · Tailwind 4 · MapLibre · Protomaps · Vitest ·
Playwright · knip. Everything, with links and licences, is on [Built with](https://internetadventurer.com/built-with).

## Configuration

Only keys (secrets, tokens, client ids) and a few boot settings live in the environment. Everything else (email
sender, map tiles, buckets, limits, budgets) is set in **Admin › Setup** the first time and **Admin › Settings** after
that, stored in the database, with a sensible default for each. The admin lists every key by name, set or missing,
and never shows a value.

- The canonical list of every variable, where to get it and its status: [docs/environment.md](docs/environment.md)
- A local template: [`.env.example`](.env.example) (setup writes `.env` for you)

## Quality gates

Nothing ships unless all of these pass, locally (`mise run check`) and in CI ([`ci.yml`](.github/workflows/ci.yml)):

| Gate | Command |
|---|---|
| Types, server and app (unused locals fail it) | `npx tsc --noEmit -p . && (cd web && npx tsc --noEmit -p .)` |
| Unused files, exports and dependencies | `npm run unused` |
| Server tests (115) against fakes | `npm test` |
| The app builds | `cd web && npm run build` |
| Browser journeys (49), through the self-hosted server | `npm run e2e` |
| Docs: banners and links | `npx tsx scripts/docs.ts --check` (also a test) |

## Deploying

**Vercel is the primary.** Pushing to `main` deploys to production at
[internetadventurer.com](https://internetadventurer.com) (the Vercel host is internetadventurer-com.vercel.app); the
build runs migrations, builds the app and writes deploy-time snapshots and prerendered pages. Branches get previews.
`ia deploy` runs every check first, then pushes.

**Hetzner is the cold standby.** The same app runs as one container (`server/node.ts` reads `vercel.json`, so routing and
headers match) on Kubernetes with CloudNativePG and the same R2 buckets. Talos on Hetzner Cloud is kept as code with nothing
running, about an hour from the latest backup; GKE is a worked third option. See [docs/self-hosting.md](docs/self-hosting.md).

| Design | Role | A month today |
|---|---|---:|
| Vercel + Neon + R2 | primary | ≈ $47 |
| Hetzner, cold | standby | ≈ $0.09 (≈ $84 once active) |
| GKE Standard | third option | ≈ $124 |

Admin › Costs › Hosting designs has each line, and the costs at ten times today's traffic.

## Operating it

The administrator runs the site from **Admin** (Setup, Members, Analytics, Operations, Data, Costs, Security, Backups,
Settings) or from a terminal with **`ia`**, which calls the same admin API with a personal ops token:

```sh
ia status                     # health, mode, sync fleet, latest deploy
ia costs mode low             # spend, forecast; switch to low-cost mode now
ia data refresh tiles         # data freshness; start a refresh
ia members pending            # sign-ups waiting; ia approve <id>
ia backup purge-old --yes     # backups: start, pause <until>, resume, purge-old, delete-all
ia storage check backup       # the two buckets; check the backup bucket's keys
ia --direct status            # when the site itself is down: the same routes, in-process
```

When something breaks: [docs/troubleshooting.md](docs/troubleshooting.md) for symptoms and fixes, and the
[runbook](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/runbook.md) for incidents.

## Documentation

| Guide | For |
|---|---|
| [Getting started](docs/getting-started.md) | explorers using the site |
| [Development](docs/development.md) | running it locally, conventions, where to change things |
| [Architecture](docs/architecture.md) | how it's built and why, with diagrams |
| [How it works](docs/how-it-works.md) | sync, trips, scores, regions, the API in detail |
| [Environment](docs/environment.md) | every key and boot setting |
| [Self-hosting](docs/self-hosting.md) | the container and Kubernetes path |
| [Troubleshooting](docs/troubleshooting.md) | symptoms, causes and fixes |
| [Accounts & privacy](docs/account-guide.md) | accounts, exports and deletion, in plain words |
| [Specs](docs/README.md#specs) | each hub's promise and what proves it |
| [Foursquare compliance](COMPLIANCE.md) | how we stay within Foursquare's terms |

Nothing personal is ever committed: tokens and keys never reach logs, and production keys live only in the
environment.

## License

Internet Adventurer will be open source under the [GNU Affero General Public License v3.0](LICENSE) from its first public
release: use it, change it and run your own copy, and if you run a modified copy for others, share your changes with them. Data sources keep their own
licenses, credited on the site's Built with page.
