# Internet Adventurer docs

| Doc | For |
|---|---|
| [getting-started.md](getting-started.md) | Explorers using the site; developers running it locally |
| [architecture.md](architecture.md) | How it's built: platforms, data flows, processing, media library, backup and restore |
| [operations.md](operations.md) | Running it: dependencies, cost modes, yearly forecast, map tiles, backups, paid place data and its cost analysis, runbook |
| [troubleshooting.md](troubleshooting.md) | Symptoms, causes and fixes |
| [account-guide.md](account-guide.md) | Accounts, privacy, exports and deletion, in plain words |
| [specs/](specs/) | Feature specs by hub: [places](specs/places.md), [story](specs/story.md), [play](specs/play.md), [community](specs/community.md), [platform](specs/platform.md) |
| [forecast.py](forecast.py) → [forecast.md](forecast.md) | The cost model; re-run with `uv run docs/forecast.py > docs/forecast.md` |
| [paid_places_model.py](paid_places_model.py) | What paid Foursquare place data would cost at 10,000 members (table in operations.md) |
