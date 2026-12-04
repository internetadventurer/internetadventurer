<img src="assets/banner-docs.svg" alt="Documentation: Every guide in one place: using it, building it, running it." width="100%" />

Pick the shelf for what you're doing. Each guide stands on its own, and links to the others where they meet.

Paths in these guides such as `server/…`, `web/…`, `scripts/…` or `tests/…` are inside [`apps/site/`](../apps/site), where the
site and the API live; `ops/`, `sdks/`, `apps/mobile/` and `docs/` are at the repository root.

## Where it's going

| Guide | What's in it |
|---|---|
| [Vision and roadmap](vision.md) | the end goal, the principles, the five layers, the eight phases, AI features and views |

## Using it

| Guide | What's in it |
|---|---|
| [Getting started](getting-started.md) | signing in, the first sync, the five hubs, place guides and the street lookup, exports |
| [Accounts & privacy](account-guide.md) | your account, what's public, exports and deletion, in plain words |
| [Contributing](contributing.md) | add who handles what in a place, as an expert or a local, with its source |
| [Governance](governance.md) | a personal project with no guarantees today; the long-term vision of an independent foundation |
| [Plan and roadmap](roadmap.md) | what happens next, in order, for members, places, data, the platform and stewardship |
| [How we build](engineering.md) | the gates, the engineering workers, and the standards for web, mobile, API, operations, design and AI |
| [Troubleshooting](troubleshooting.md) | what you see, why, and what to do |

## Building it

| Guide | What's in it |
|---|---|
| [Development](development.md) | **start here**: from zero to a running site (the dev container, `mise run setup` or `mise run demo`), every task, the code, conventions, where to change things, tests |
| [Architecture](architecture.md) | the platforms, the code by layer, data flows, storage, security, cost control and fault tolerance, and the end state |
| [How it works](how-it-works.md) | the sync engine, trips, favourites and best-of lists, regions, the API layout |
| [Design system](design-system.md) | the tokens, type, page layout and components that keep the site, the docs and the admin one product |
| [Environment](environment.md) | every key and boot setting: where to get it, its status, what to do |

## Building on it

| Guide | What's in it |
|---|---|
| [The API and developer platform](api.md) | open data and member APIs, apps and credentials, OAuth 2.1, webhooks, proposals, MCP, and the platform's pages (`/platform`) and how they're built |
| [Client libraries](sdks.md) | Node, TypeScript, Python, PHP, Go, Ruby, curl and Postman: generated from the OpenAPI document, tested in their own languages, one version, releasing |
| [Open place research](open-data.md) | our own data repository's release: researched facts, the atlas, rankings (`/places/best`), moving (`/places/move`), licences and who does what, Discover, and the way contributions get back |
| [Giving back](giving-back.md) | Overture, OpenStreetMap, Wikidata and OpenTopography: what we use and how we give back |
| [Localization](localization.md) | the five languages, how translations work, and adding one |
| [The phone app](mobile.md) | the Expo app for iPhone and Android: screens, sign-in, the API it uses, running and building it |
| Package READMEs | [sdks/](../sdks/README.md) · [TypeScript](../sdks/typescript/README.md) · [Python](../sdks/python/README.md) · [PHP](../sdks/php/README.md) · [Go](../sdks/go/README.md) · [Ruby](../sdks/ruby/README.md) · [mobile/](../apps/mobile/README.md) |
| On the site | [Developer platform](https://internetadventurer.com/platform) · [Getting started](https://internetadventurer.com/platform/documentation) · [Reference](https://internetadventurer.com/platform/documentation/reference) · [Client libraries](https://internetadventurer.com/platform/documentation/libraries) |

## Running it

Every operational how-to lives in [`ops/docs/`](../ops/docs/README.md), beside the infrastructure it
describes:

| Guide | What's in it |
|---|---|
| [From zero to production](../ops/docs/deploy-from-zero.md) | a new production site from nothing: accounts and shared credentials, domain, Vercel, Neon, R2, Resend, Foursquare, every integration, hardening |
| [Your laptop from zero](../ops/docs/laptop-from-zero.md) | a new Mac or Ubuntu laptop: disk encryption, passwords, passkeys, SSH and signing keys, the toolchain, then this repository |
| [A new developer from zero](../ops/docs/developer-from-zero.md) | access, accounts and the first change, in order |
| [Self-hosting](../ops/docs/self-hosting.md) | the container, the Helm chart, the Hetzner standby and Google, with what each costs |
| [Releasing the client libraries](../ops/docs/release-sdks.md) · [the phone app](../ops/docs/release-mobile.md) · [the open data](../ops/docs/release-open-data.md) | npm, PyPI, Packagist, Go and RubyGems · EAS builds, TestFlight and Google Play · building and pulling the research release |
| [Operations guide](../ops/docs/operations.md) · [Runbook](../ops/docs/runbook.md) | dependencies, costs and modes, storage, offline mode, backups · incidents, step by step |
| [Hosting](../ops/docs/hosting.md) · [DNS](../ops/docs/dns-migration.md) | the three designs and failing over · the registrar and DNS |

## Specs

One per hub: its promise, who it's for, what it does, and the tests that prove it.

| Spec | Promise |
|---|---|
| [Location platform](specs/location.md) | every place you've been, from every source, in one timeline you own |
| [The world](specs/world.md) | place pages from globe to street, every source credited |
| [Trips, tours & planning](specs/trips.md) | themed tours, this weekend for you, group trips, the best time to go |
| [Circles & safety](specs/circles.md) | sharing at the right precision, last seen and Check In, federation |
| [Map & places](specs/places.md) | everywhere you've been and want to go, on one map, ranked and ready to route |
| [Story & stats](specs/story.md) | your travels told back to you as a story |
| [Play](specs/play.md) | games built from real places, alone or racing friends |
| [Community](specs/community.md) | how far everyone has gone, totals only |
| [Platform](specs/platform.md) | your history is safe, yours to take anywhere, and keeps working when things break |
| [Check-ins, circles and privacy: the frontend](specs/frontend-social.md) | one audience model for check-ins, places, circles, federation and the privacy center |
| [Publishing, newsletter, photo library and KPIs](specs/publishing.md) | journeys under editorial review, AI drafts, the newsletter, the photo library and Admin › KPIs |

**Vision and roadmap:** [Open product vision](vision.md) (the vision, use cases only we can solve, what to add next
and the roadmap by product, engineering and data).

**Reading these in the app:** the administrator can read and search every doc in **Admin › Docs**, and each admin
section links to the guide behind it.

**Product requirements:** [MVP and KPIs](prd/product.md) (the 13 MVP items, all built, the 21 KPIs and how each is
measured) · [Check-ins, places, circles and privacy](prd/checkins-circles-privacy.md).

## Where things live

One repository holds everything that runs Internet Adventurer: the site and its runtime operations in
[`apps/site/`](../apps/site) (Admin, the `ia` CLI, the cost guard, offline mode, backups, storage), the phone app in
[`apps/mobile/`](../apps/mobile/README.md), the client libraries in [`sdks/`](../sdks/README.md), and [`ops/`](../ops/README.md):
infrastructure as code (R2, Vercel, GitHub, DNS), the monthly data jobs (open places, map tiles), the Kubernetes examples
and every operational how-to (above). Engineering docs (how a thing is built and changed) live here in `docs/`; how-tos
for running, releasing and recovering it live in `ops/docs/`, next to the infrastructure. Each links to the other where
they meet. The open place research is its own repository, [internetadventurer/data](https://github.com/internetadventurer/data):
check it out beside this one and bring its release in with `mise run opendata:pull`. GitHub Actions is paused for now,
so the checks run locally (`mise run check`) and the monthly data jobs run by hand. Everything needed to run the project
lives in these two repositories.

## How these docs are written

- **Plain words first, detail second.** Each page opens with what it's for; tables and diagrams carry the detail.
- **One look.** Every page starts with a banner in the site's style, drawn by `apps/site/scripts/docs.ts`; diagrams use the
  brand tokens (`web/src/tokens.json`: sky, sea, beacon and navy, see [the design system](design-system.md)).
- **Always current.** `mise run docs` (also run by the tests) fails on a missing banner or a broken
  relative link. A change that alters behaviour updates its doc in the same commit.
- **Names as people read them.** Admin paths are written Admin › Section, commands in `code`, products by their own
  names and linked where they're first mentioned.
