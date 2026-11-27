# Internet Adventurer: operational how-tos

Everything about running, releasing and recovering Internet Adventurer lives here, next to the infrastructure it
describes. How the app is built and changed lives with the code, in the
[internetadventurer.com docs](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/README.md); each side links to the other where they meet.

## Starting from zero

| Guide | When | Ends with |
|---|---|---|
| [Your laptop from zero](laptop-from-zero.md) | a new Mac or Ubuntu laptop | it locked down, your keys safe, the toolchain in, the app repository set up |
| [A new developer from zero](developer-from-zero.md) | someone joins | access, accounts, a running site and a first change merged |
| [From zero to production](deploy-from-zero.md) | a new production site from nothing | every account, key, platform and integration, in order, hardened |
| [Self-hosting](self-hosting.md) | running it off Vercel | the container, the Helm chart, the Hetzner standby or Google, with costs |

## Releasing

| Guide | What it ships |
|---|---|
| [Releasing the client libraries](release-sdks.md) | npm, PyPI, Packagist, the Go proxy and RubyGems, together |
| [Releasing the phone app](release-mobile.md) | EAS builds, TestFlight and the App Store, Google Play, over-the-air updates |
| [Releasing the open data](release-open-data.md) | building the research release, pulling it into the app, shipping it, and the site's contributions back as a run file |
| Deploying the site | `ia deploy` in the app repository: every check, then a push to main that Vercel deploys ([Development › Shipping](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/development.md#shipping)) |

## Running it

| Guide | What's in it |
|---|---|
| [Operations](operations.md) | dependencies, costs and cost modes, storage, offline mode, backups, the `ia` CLI, scheduled work |
| [Runbook](runbook.md) | symptom → cause → fix, for whoever is on call |
| [Hosting](hosting.md) | the three designs, what each costs, failing over to Hetzner and the quarterly drill |
| [DNS and the registrar](dns-migration.md) | Porkbun and Cloudflare for every domain, who does each step, rolling back |
| [Cost models](models/) | the hosting designs and the growth forecast, as code and their written output |

## In the app repository

[Development](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/development.md) (from a fresh clone to a running site, every task) ·
[Architecture](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/architecture.md) · [Environment](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/environment.md) (every key: these guides create
them) · [The API](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/api.md) · [Client libraries](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/sdks.md) · [The phone app](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/mobile.md) ·
[Troubleshooting](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/troubleshooting.md)
