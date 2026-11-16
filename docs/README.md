# Internet Adventurer docs

| Doc | For |
|---|---|
| [getting-started.md](getting-started.md) | Explorers using the site; developers running it locally |
| [architecture.md](architecture.md) | How it's built: platforms, data flows, processing, media library, backup and restore |
| [operations guide](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/operations.md) and [runbook](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/runbook.md) | Running it (in **internetadventurer-operations**, with the infrastructure code and scheduled jobs): dependencies, cost modes, forecast, storage, offline mode, backups, paid place data |
| [troubleshooting.md](troubleshooting.md) | Symptoms, causes and fixes for explorers and developers (operators: the runbook) |
| [account-guide.md](account-guide.md) | Accounts, privacy, exports and deletion, in plain words |
| [specs/](specs/) | Feature specs by hub: [places](specs/places.md), [story](specs/story.md), [play](specs/play.md), [community](specs/community.md), [platform](specs/platform.md) |
| [cost models](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/models/) | The yearly forecast and the paid-places model (internetadventurer-operations) |

**Where things live.** This repository is the product: the app and its runtime operations (Admin, the `ia` CLI, the cost
guard, offline mode, backups, the storage layout). [internetadventurer-operations](https://github.com/dustinwhittle/internetadventurer-operations)
is the organisation layer on top of the shared operations core: infrastructure as code (R2, Vercel, GitHub, DNS), the
scheduled data jobs (open places enrichment, map tiles), machine setup, and the operations guide and runbook.
