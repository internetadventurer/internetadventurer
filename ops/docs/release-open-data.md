# Releasing the open data

How a change in the open data repository (internetadventurer-data: criteria, research runs, profiles, the visa
relation, the authorities archive) reaches internetadventurer.com. How it's built and where each part shows:
[Open place research](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/open-data.md).

## Once

| What | Who | Set up |
|---|---|---|
| The repository | you | create `internetadventurer/internetadventurer-data` on GitHub (private until the first public release) and push the local repository's `main` |
| The tools | anyone | `mise install && uv sync` in the data repository; `uv run ia-data check` should show 0 errors |
| A checkout beside the app | anyone | clone it next to `internetadventurer.com`, so `mise run opendata:pull` finds `../internetadventurer-data` |

## Each release

1. **Merge the change** in the data repository. Every pull request runs `uv run ia-data check`, `uv run pytest -q` and
   `uv run ruff check`. GitHub Actions is paused on this account, so the reviewer runs them locally.
2. **Build the release:** `uv run ia-data build`. This writes `dist/ia-research.json` and `dist/coverage.md`. Commit
   `dist/` with the change; a test fails when it's stale.
3. **Pull it into the app:** in internetadventurer.com, `mise run opendata:pull`. This writes
   `server/data/opendata.json.gz` and dates it in `server/data/manifest.json`.
4. **Ship it** like any change: the gate, then deploy. On the next reference tick (hourly), the release's values become
   claims. In Admin, **Research › Sync** does it at once and shows what was added, changed and removed.
5. **Check it:** `/open/data/places` shows the new version and coverage; a changed place's page shows the new value under
   Researched facts, with its source.

## Contributions from the site

Members' suggestions an editor accepted, and Discover's approved findings, reach the data repository as a run file:

1. Admin › Research › **Export** (`/api/v1/admin/opendata/export`) downloads `YYYY-MM-DD-site-contributions-….json`.
2. Put it in the data repository's `runs/<year>/`, run `uv run ia-data check`, fix anything it reports, and open a pull
   request.
3. Release as above. Authority leads (`/api/v1/admin/opendata/authority-leads`) are added to `authorities/` by hand,
   from the official pages they cite.

## Discover

Discover (Admin only, on a place page) calls the model with web search. Each run is metered against the monthly AI cap:
the search fee is `ai.web_search_usd_per_1000` (default $10 per 1,000 searches), and each run is capped at 8 searches.
It runs at most once a day per place. If it returns nothing useful, check Admin › AI for the cap, and the place's queue
(`/api/v1/admin/opendata/discover/<place id>`) for what it was asked.

## When something is wrong

| Symptom | Cause | Fix |
|---|---|---|
| `/open/data/places` shows version `none` | no release bundled | `mise run opendata:pull`, commit, deploy |
| A value is missing from a place page | the place isn't in the reference yet (Admin › Research shows `unresolved`) | wait for the reference to load it; the sync retries when more places arrive |
| A value shows the wrong source | fix it in the data repository with a new run (never edit a merged run), then release | |
| A ranking looks off | weights or missing data | open the place in `/places/best` and check its parts; each value links to its source |
