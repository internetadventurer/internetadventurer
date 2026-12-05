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

Internet Adventurer is your life in places, and the open guide to every place: a free, open-data home for your location
history, beside open research on who runs what in every place. It is open source: the code under the AGPL-3.0, the
research data ([internetadventurer/data](https://github.com/internetadventurer/data)) under CC0.

**Your places.** It turns years of
check-ins, visits, GPS trails and photos, imported from the apps and devices you've used, into a world atlas, trips
with journals, best-of lists, a story of your travels, games built from real places, and a complete archive you can
take anywhere. Every source is just an import: check-in apps, Google Timeline, GPX, KML and GeoJSON files, Strava,
photo libraries, and the platform's own API. Open data (OpenStreetMap, Wikidata, Overture, Foursquare Open Source
Places and more) describes the places.

**Every place.** A guide for every US state and city says who supplies power and water, who takes the trash, who
collects each tax, and where to register a car, vote or start a company, each fact from an official page
([`internetadventurer/data`](https://github.com/internetadventurer/data), CC0). The street lookup answers the same for
any US address and keeps nothing you type. Experts and locals contribute, an editor checks every fact, and the site
speaks English, Spanish, Catalan, French and German.

Members create an account with their email; the first account becomes the
administrator and approves everyone else (the site is in beta). It is a free, strictly non-commercial personal project
of Dustin Whittle, provided as is with no guarantees. It runs for as long as he wants to manage and pay for it, or until
donations make it self-funded; the long-term vision is an independent foundation that owns it. See
[governance](docs/governance.md) and the [roadmap](docs/roadmap.md).

Where it's going: every import in one timeline, place pages from the globe to the street, circles for friends and family,
our own check-ins over ActivityPub, open data given back as an API, and iOS, Android, watch and Mac ops apps. See
[Vision and roadmap](docs/vision.md).

> [!NOTE]
> *Travel Insights* is the tagline, not the name. **Internet Adventurer** is what people read, `internetadventurer` is
> the clean name (packages, files, buckets), and `ia` is the short form and prefix (`ia` CLI, `IA_*`, `ia_*` cookies,
> `X-IA-*` headers).

## Contents

- [Start here](#start-here): [the dev container](#the-dev-container) · [your own machine](#your-own-machine) · [the demo](#the-demo)
- [Everyday commands](#everyday-commands)
- [What's in the repository](#whats-in-the-repository)
- [How it fits together](#how-it-fits-together)
- [Configuration](#configuration)
- [Quality gates](#quality-gates)
- [Deploying](#deploying)
- [Operating it](#operating-it)
- [Documentation](#documentation)

## Start here

Three ways in, from nothing. Each ends with the doctor (`mise run doctor`), which lists anything still missing and the
command that fixes it.

| You have | Do | You get |
|---|---|---|
| Docker and VS Code, Cursor or Codespaces | open the repository **in its dev container** | everything installed and running beside you |
| a Mac or Ubuntu machine | `mise run setup` | the same, on your machine |
| five minutes | `mise run demo` | the whole site with a demo member, offline |

### The dev container

Open the repository and choose **Reopen in Container** (or create a Codespace). [`.devcontainer/`](.devcontainer)
starts Postgres and the S3 store beside you, installs the toolchain from [`mise.toml`](mise.toml), every package and
Playwright, writes a `.env` and migrates the database. Then `mise run demo` or `mise run dev`.

### Your own machine

One line, from nothing to a running site:

```sh
gh repo clone internetadventurer/internetadventurer && cd internetadventurer && mise run setup
```

[`apps/site/scripts/setup.sh`](apps/site/scripts/setup.sh) installs everything, and is safe to run again at any time.
`mise run setup` runs it without the System step (you have mise already); on a machine without mise, run
`apps/site/scripts/setup.sh` from the clone instead:

| Step | What happens |
|---|---|
| System | git, gh and [Podman](https://podman.io) (the container runtime the servers run), then [mise](https://mise.jdx.dev) |
| Toolchain | exactly what [`mise.toml`](mise.toml) pins: Node 26, pnpm 12, Python 3.15, uv, the Vercel and GitHub CLIs |
| Packages | every package in the pnpm workspace (one lockfile), and Playwright's Chromium for the browser tests |
| Services | in containers ([`compose.yaml`](apps/site/compose.yaml)): Postgres 18, and MinIO as the S3 store with both buckets |
| Settings | `apps/site/.env` with fresh local secrets (kept if one exists), then the database migrations |
| Doctor | [`scripts/doctor.ts`](apps/site/scripts/doctor.ts): what's still missing, and how to fix it |

Options: `--check` prints what it would do, `--no-system` skips installing system packages, `--no-browser` skips
Playwright, and `--no-services` uses your own Postgres (set `DATABASE_URL` first, for example a Neon branch). macOS 15+
on Apple silicon or Intel (Homebrew, then Podman) and Ubuntu 24.04+ or Debian 13 (apt, then rootless Podman).
`CONTAINER_RUNTIME=docker` uses Docker instead.

A whole new laptop, locked down first (disk encryption, passwords, passkeys, SSH and signing keys)? Follow
[Your laptop from zero](ops/docs/laptop-from-zero.md), which ends here.

### The demo

```sh
mise run demo       # http://localhost:8090
```

The whole site with stand-ins for Foursquare and every open-data service, a fresh database each start, and mail
caught instead of sent: sign in with Foursquare and you're **Dana Owner**, the administrator, with about 600
check-ins, trips, lists and photos across Europe and Japan. Nothing reaches the internet. It's the quickest way to see
every page, and what the browser tests run against.

To sign in with your own history instead, add your Foursquare app's client id and secret to `.env`
([developer console](https://foursquare.com/developers/home); redirect URI
`http://localhost:8000/api/v1/integrations/swarm/callback`) and run `mise run dev`.

## Everyday commands

Every task is a `mise run` name (`mise tasks` lists them with what each does); the docs use the same names.

| Command | What it does |
|---|---|
| `mise run setup` · `mise run doctor` | set up from a fresh clone · what's missing and how to fix it |
| `mise run demo` | the whole site with a demo member and stand-ins, offline, on `http://localhost:8090` |
| `mise run dev` | the site on `http://localhost:8000` (Vite, hot reload) with the API behind it; background work runs in-process |
| `mise run services` | start Postgres and the S3 store in containers (`apps/site/scripts/compose down` stops them; `down -v` starts clean) |
| `mise run test` | the server tests (Vitest) against Postgres and stand-ins for Foursquare, S3 and mail |
| `mise run build` then `mise run e2e` | the browser tests (Playwright): every journey through the whole app |
| `mise run check` | every check that gates a deploy, in order, stopping at the first failure (`ia check` runs the same, without the ops checks) |
| `mise run opendata:pull` | bring in the open data release from a checkout of `internetadventurer/data` beside this one |
| `mise run db:generate -- --name <what>` · `mise run db:migrate` | a migration from `server/db/schema.ts` · apply them |
| `mise run sdk` · `mise run sdk:test` | regenerate the client libraries from the OpenAPI document · run each one's own tests ([docs/sdks.md](docs/sdks.md)) |
| `mise run mobile` | the phone app's dev server ([mobile/](apps/mobile/README.md)) |
| `mise run docs` | redraw the docs' banners, regenerate the environment list, check every link |
| `apps/site/scripts/compose --profile app up --build` | the production container image on `http://localhost:3000` |
| `mise run ia -- help` | the operations CLI (below) |

## What's in the repository

```text
internetadventurer/
├── apps/
│   ├── site/                 the site and the API (deployed by Vercel from this folder)
│   │   ├── web/              the app: SolidJS 2, TanStack Router and Query, Tailwind 4, MapLibre (src/routes, src/components, src/lib, public/)
│   │   ├── server/           the API: Hono on Node 26 (app.ts, routes/, features/, sync/, db/, security/, config.ts, errors.ts, node.ts, data/)
│   │   ├── api/              Vercel Function entry points (the API, the queue consumer)
│   │   ├── middleware.ts     Vercel Routing Middleware: the computed security policy on every page
│   │   ├── bin/ia.ts         ia with --direct (the site's routes in-process); the commands are in packages/cli
│   │   ├── drizzle/          SQL migrations (0000 is the squashed baseline)
│   │   ├── tests/  e2e/      Vitest against fakes · Playwright journeys and the read-only production smoke test
│   │   ├── scripts/          setup.sh, doctor, demo, the client library generator and releases, snapshots, the docs' banners, link audit
│   │   ├── deploy/           the container image and the Helm chart (the private-cloud path)
│   │   ├── compose.yaml      local services in containers (Postgres 18, MinIO)
│   │   └── vercel.json       routing, headers, cron and functions; also read by the self-hosted server
│   └── mobile/               the iPhone and Android app (Expo, React Native): sign in, check in, check-ins (apps/mobile/README.md)
├── packages/                 cli (ia, on citty: operations, data jobs, Wikidata, the data repository, checks) and tsconfig
├── sdks/                     the client libraries as packages: typescript, python, php, go, ruby, plus curl and Postman (sdks/README.md)
├── ops/                      how it runs in production: infrastructure as code, the monthly data jobs, every operational how-to (ops/README.md)
├── docs/                     every product and engineering guide (start at docs/README.md); docs/assets holds the banners
├── .devcontainer/            the dev container: the toolchain and services, ready
├── .github/workflows/        image (the container): dormant while GitHub Actions is paused; the data jobs run in Vercel Sandbox
├── mise.toml                 the toolchain and every task (mise tasks)
└── package.json  pnpm-workspace.yaml  turbo.json    the pnpm workspace and Turborepo's tasks
```

The operational how-tos (from zero to production, your laptop from zero, self-hosting, releasing the client
libraries and the phone app, the runbook), the infrastructure as code (R2, Vercel, GitHub, DNS) and the monthly data
jobs live in [`ops/`](ops/README.md). The open place research is its own repository,
[internetadventurer/data](https://github.com/internetadventurer/data): check it out beside this one (as `../data` or
`../internetadventurer-data`), build it there (`uv run ia-data build`), then `mise run opendata:pull` here.

## How it fits together

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#e6f3fc", "primaryTextColor": "#0d1321", "primaryBorderColor": "#155e95", "lineColor": "#4a5262", "secondaryColor": "#e9f6ee", "tertiaryColor": "#f6f8fb", "fontFamily": "Atkinson Hyperlegible Next, system-ui, sans-serif"}}}%%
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
- A local template: [`apps/site/.env.example`](apps/site/.env.example) (setup writes `apps/site/.env` for you)

## Quality gates

Nothing ships unless all of these pass. GitHub Actions is paused (billing), so they run on your machine with
`mise run check` before you push; the workflows in `.github/workflows/` are kept but don't run.

| Gate | Command |
|---|---|
| Types in every package (unused locals fail it) | `pnpm turbo run typecheck` |
| Unused files, exports and dependencies | `pnpm turbo run unused` |
| The builds (the web app, the docs staged into the site) | `pnpm turbo run build` |
| Server tests against fakes | `pnpm turbo run test` |
| Browser journeys, through the self-hosted server | `pnpm turbo run e2e` |
| Docs: banners and links | `pnpm --filter @internetadventurer/site exec tsx scripts/docs.ts --check` (`mise run docs` also redraws and regenerates) |
| The ops layer: OpenTofu format, the jobs' code, the cost table | `mise run ops:check` |

## Deploying

**Vercel is the primary.** It builds from Root Directory `apps/site`, with files outside it included. Pushing to `main` deploys to production at
[internetadventurer.com](https://internetadventurer.com) (the Vercel host is internetadventurer.vercel.app); the
build runs migrations, builds the app and writes deploy-time snapshots and prerendered pages. Branches get previews.
Nothing checks a push for you, so run `mise run check` first; `ia deploy` runs `ia check`, then pushes.

**Hetzner is the cold standby.** The same app runs as one container (`apps/site/server/node.ts` reads `vercel.json`, so routing and
headers match) on Kubernetes with CloudNativePG and the same R2 buckets. Talos on Hetzner Cloud is kept as code with nothing
running, about an hour from the latest backup; GKE is a worked third option. See [Self-hosting](ops/docs/self-hosting.md).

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
ia status                     # health, cost mode, spend, offline cache, data that needs attention
ia costs mode low             # spend, forecast; switch to low-cost mode now
ia data refresh tiles         # data freshness; start a refresh
ia members pending            # sign-ups waiting; ia approve <id>
ia backup purge-old --yes     # backups: start, pause <until>, resume, purge-old, delete-all
ia storage check backup       # the two buckets; check the backup bucket's keys
ia jobs run fsq_os            # data jobs in Vercel Sandbox; ia jobs shows each one's last run and spend
ia world status               # the world loader; ia world former lists designations that ended
ia wikidata queue             # edits we propose to Wikidata; approve, then ia wikidata run
ia datarepo check             # the open data repository's own ia-data
ia check                      # every check that gates a deploy; ia deploy runs it, then pushes main
ia --direct status            # when the site itself is down: the same routes, in-process
```

When something breaks: [docs/troubleshooting.md](docs/troubleshooting.md) for symptoms and fixes, and the
[runbook](ops/docs/runbook.md) for incidents.

## Documentation

Every guide is listed, by what you're doing, in [docs/README.md](docs/README.md). The ones most people need first:

| Guide | For |
|---|---|
| [Getting started](docs/getting-started.md) · [Accounts & privacy](docs/account-guide.md) | explorers using the site |
| [Development](docs/development.md) | from zero to a running site, conventions, where to change things, tests |
| [Architecture](docs/architecture.md) · [How it works](docs/how-it-works.md) | how it's built and why · sync, trips, scores, regions |
| [The API and developer platform](docs/api.md) | the external API, apps, OAuth, webhooks, the platform's pages |
| [Client libraries](docs/sdks.md) | how the seven libraries are generated, tested, versioned and released |
| [The phone app](docs/mobile.md) | the Expo app: how it's built, signs in and talks to the API |
| [Contributing](docs/contributing.md) · [Localization](docs/localization.md) · [Governance](docs/governance.md) · [Giving back](docs/giving-back.md) | adding who handles what in a place · the five languages · who owns and runs it · what we give back to open data |
| [Open place research](docs/open-data.md) | our own data repository: researched facts, the atlas, rankings, moving, licences and who does what |
| [Environment](docs/environment.md) | every key and boot setting |
| [Troubleshooting](docs/troubleshooting.md) | symptoms, causes and fixes |
| [Operations](ops/docs/README.md) | every operational how-to: production from zero, laptop from zero, self-hosting, releases, the runbook |
| [Foursquare compliance](COMPLIANCE.md) | how we stay within Foursquare's terms |

Nothing personal is ever committed: tokens and keys never reach logs, and production keys live only in the
environment.

## License

Copyright © 2026 Dustin Whittle and contributors. Internet Adventurer is open source under the [GNU Affero General Public License v3.0](LICENSE):
use it, change it and run your own copy, and if you run a modified copy for others, share your changes with them. Data sources keep their own
licenses, credited on the site's Built with page.
