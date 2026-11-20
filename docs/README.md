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
| [Your laptop from zero](bootstrap.md) | a new Mac or Ubuntu laptop: disk encryption, Bitwarden for passwords, passkeys, one-time codes and SSH keys, signed commits, the toolchain with Node LTS |
| [Development](development.md) | from a fresh clone to a running site; containers; conventions; where to change things; tests |
| [Architecture](architecture.md) | the platforms, the code by layer, data flows, storage, security, cost control and fault tolerance, with diagrams |
| [How it works](how-it-works.md) | the sync engine, trips, favourites and best-of lists, regions, the API layout |
| [Design system](design-system.md) | the tokens, type, components and rules that keep the site, the docs and the admin looking like one product |

## Running it

| Guide | What's in it |
|---|---|
| [From zero to production](deploy-from-zero.md) | a new production site from nothing: accounts and shared credentials, domain, Vercel, Neon, R2, Resend, Foursquare, every integration, hardening |
| [Environment](environment.md) | every key and boot setting: where to get it, its status, what to do |
| [Self-hosting](self-hosting.md) | the container, the Helm chart, the Hetzner standby and Google, with what each costs |
| [Operations guide](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/operations.md) | dependencies, costs and cost modes, storage, offline mode, backups (in internetadventurer-operations) |
| [Runbook](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/runbook.md) | incidents, step by step (in internetadventurer-operations) |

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
| [The external API and developer platform](api.md) | open data and member APIs, apps and credentials, OpenAPI, MCP and SDKs |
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
data jobs (open places, map tiles), the Kubernetes examples, machine setup, the operations guide and the runbook.

## How these docs are written

- **Plain words first, detail second.** Each page opens with what it's for; tables and diagrams carry the detail.
- **One look.** Every page starts with a banner in the site's style, drawn by `scripts/docs.ts`; diagrams use the
  site's palette (celadon `#E3F8F2`, emerald `#057A5F`, dark blue `#5B4BFF`, night `#0B1020`).
- **Always current.** `npx tsx scripts/docs.ts --check` (also run by the tests) fails on a missing banner or a broken
  relative link. A change that alters behaviour updates its doc in the same commit.
- **Names as people read them.** Admin paths are written Admin › Section, commands in `code`, products by their own
  names and linked where they're first mentioned.
