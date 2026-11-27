<img src="assets/banner-docs.svg" alt="Documentation: Every guide in one place: using it, building it, running it." width="100%" />

Pick the shelf for what you're doing. Each guide stands on its own, and links to the others where they meet.

## Where it's going

| Guide | What's in it |
|---|---|
| [Vision and roadmap](vision.md) | the end goal, the principles, the five layers, the eight phases, AI features and views |

## Using it

| Guide | What's in it |
|---|---|
| [Getting started](getting-started.md) | signing in, the first sync, the five hubs, search, exports |
| [Accounts & privacy](account-guide.md) | your account, what's public, exports and deletion, in plain words |
| [Troubleshooting](troubleshooting.md) | what you see, why, and what to do |

## Building it

| Guide | What's in it |
|---|---|
| [Development](development.md) | **start here**: from zero to a running site (the dev container, `./scripts/setup.sh` or `mise run demo`), every task, the code, conventions, where to change things, tests |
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
| [The phone app](mobile.md) | the Expo app for iPhone and Android: screens, sign-in, the API it uses, running and building it |
| Package READMEs | [sdks/](../sdks/README.md) · [TypeScript](../sdks/typescript/README.md) · [Python](../sdks/python/README.md) · [PHP](../sdks/php/README.md) · [Go](../sdks/go/README.md) · [Ruby](../sdks/ruby/README.md) · [mobile/](../mobile/README.md) |
| On the site | [Developer platform](https://internetadventurer.com/platform) · [Getting started](https://internetadventurer.com/platform/documentation) · [Reference](https://internetadventurer.com/platform/documentation/reference) · [Client libraries](https://internetadventurer.com/platform/documentation/libraries) |

## Running it

Every operational how-to lives in [internetadventurer-operations](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/README.md), beside the infrastructure it
describes:

| Guide | What's in it |
|---|---|
| [From zero to production](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/deploy-from-zero.md) | a new production site from nothing: accounts and shared credentials, domain, Vercel, Neon, R2, Resend, Foursquare, every integration, hardening |
| [Your laptop from zero](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/laptop-from-zero.md) | a new Mac or Ubuntu laptop: disk encryption, passwords, passkeys, SSH and signing keys, the toolchain, then this repository |
| [A new developer from zero](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/developer-from-zero.md) | access, accounts and the first change, in order |
| [Self-hosting](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/self-hosting.md) | the container, the Helm chart, the Hetzner standby and Google, with what each costs |
| [Releasing the client libraries](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/release-sdks.md) · [the phone app](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/release-mobile.md) · [the open data](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/release-open-data.md) | npm, PyPI, Packagist, Go and RubyGems · EAS builds, TestFlight and Google Play · building and pulling the research release |
| [Operations guide](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/operations.md) · [Runbook](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/runbook.md) | dependencies, costs and modes, storage, offline mode, backups · incidents, step by step |
| [Hosting](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/hosting.md) · [DNS](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/dns-migration.md) | the three designs and failing over · the registrar and DNS |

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

This repository is the product: the app and its runtime operations (Admin, the `ia` CLI, the cost guard, offline
mode, backups, storage). [internetadventurer-operations](https://github.com/dustinwhittle/internetadventurer-operations)
is the organisation layer on the shared operations core: infrastructure as code (R2, Vercel, GitHub, DNS), the monthly
data jobs (open places, map tiles), the Kubernetes examples, machine setup, and every operational how-to (above).
Engineering docs (how a thing is built and changed) live here, next to the code; how-tos for running, releasing and
recovering it live there, next to the infrastructure. Each links to the other where they meet.

## How these docs are written

- **Plain words first, detail second.** Each page opens with what it's for; tables and diagrams carry the detail.
- **One look.** Every page starts with a banner in the site's style, drawn by `scripts/docs.ts`; diagrams use the
  site's palette (celadon `#E3F8F2`, emerald `#057A5F`, dark blue `#5B4BFF`, night `#0B1020`).
- **Always current.** `npx tsx scripts/docs.ts --check` (also run by the tests) fails on a missing banner or a broken
  relative link. A change that alters behaviour updates its doc in the same commit.
- **Names as people read them.** Admin paths are written Admin › Section, commands in `code`, products by their own
  names and linked where they're first mentioned.
