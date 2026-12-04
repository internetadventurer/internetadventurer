# Internet Adventurer: operational how-tos

Everything about running, releasing and recovering Internet Adventurer lives here, next to the infrastructure it
describes. How the app is built and changed lives with the code, in the
[docs at the repository root](../../docs/README.md); each side links to the other where they meet.

## Starting from zero

| Guide | When | Ends with |
|---|---|---|
| [Your laptop from zero](laptop-from-zero.md) | a new Mac or Ubuntu laptop | it locked down, your keys safe, the toolchain in, this repository set up |
| [A new developer from zero](developer-from-zero.md) | someone joins | access, accounts, a running site and a first change merged |
| [From zero to production](deploy-from-zero.md) | a new production site from nothing | every account, key, platform and integration, in order, hardened |
| [Self-hosting](self-hosting.md) | running it off Vercel | the container, the Helm chart, the Hetzner standby or Google, with costs |

## Releasing

| Guide | What it ships |
|---|---|
| [Releasing the client libraries](release-sdks.md) | npm, PyPI, Packagist, the Go proxy and RubyGems, together |
| [Releasing the phone app](release-mobile.md) | EAS builds, TestFlight and the App Store, Google Play, over-the-air updates |
| [Releasing the open data](release-open-data.md) | building the research release, pulling it into the app, shipping it, and the site's contributions back as a run file |
| Deploying the site | `mise run check`, then a push to main that Vercel deploys, or `ia deploy` for both; checks run locally while GitHub Actions is paused ([Development › Shipping](../../docs/development.md#shipping)) |

## Running it

| Guide | What's in it |
|---|---|
| [Operations](operations.md) | dependencies, costs and cost modes, storage, offline mode, backups, the `ia` CLI, scheduled work |
| [Runbook](runbook.md) | symptom → cause → fix, for whoever is on call |
| [Incidents](incidents.md) | severity, the first hour, postmortems, the service objectives, restore drills, a leaked secret |
| [Hosting](hosting.md) | the three designs, what each costs, failing over to Hetzner and the quarterly drill |
| [DNS and the registrar](dns-migration.md) | Porkbun and Cloudflare for every domain, who does each step, rolling back |
| [Cost models](models/) | the hosting designs and the growth forecast, as code and their written output |

## Elsewhere in this repository

[Development](../../docs/development.md) (from a fresh clone to a running site, every task) ·
[Architecture](../../docs/architecture.md) · [Environment](../../docs/environment.md) (every key: these guides create
them) · [The API](../../docs/api.md) · [Client libraries](../../docs/sdks.md) · [The phone app](../../docs/mobile.md) ·
[Troubleshooting](../../docs/troubleshooting.md)
