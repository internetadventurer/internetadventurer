# Releasing the open data

How a change in the open data repository (internetadventurer/data: criteria, research runs, profiles, the visa
relation, the authorities archive) reaches the site. How it's built and where each part shows:
[Open place research](../../docs/open-data.md).

## Once

| What | Who | Set up |
|---|---|---|
| The repository | you | create `internetadventurer/data` on GitHub (private until the first public release) and push the local repository's `main` |
| The tools | anyone | `mise install && uv sync` in the data repository; `uv run ia-data check` should show 0 errors |
| A checkout beside this repository | anyone | `gh repo clone internetadventurer/data` next to `internetadventurer`, so `mise run opendata:pull` finds `../data` (`../internetadventurer-data` works too) |

## Each release

1. **Merge the change** in the data repository. Every pull request runs `uv run ia-data check`, `uv run pytest -q` and
   `uv run ruff check`. GitHub Actions is paused on this account, so the reviewer runs them locally.
2. **Build the release:** `uv run ia-data build`. This writes `dist/ia-research.json` and `dist/coverage.md`. Commit
   `dist/` with the change; a test fails when it's stale.
3. **Pull it into the app:** in this repository, `mise run opendata:pull`. This writes
   `apps/site/server/data/opendata.json.gz` and dates it in `apps/site/server/data/manifest.json`; commit both.
4. **Ship it** like any change: `mise run check`, then deploy. On the next reference tick, the release's values become
   claims. `ia api POST /api/v1/admin/opendata/sync` does it at once and shows what was added, changed and removed.
5. **Check it:** `/open/data/places` shows the new version and coverage; a changed place's page shows the new value under
   Researched facts, with its source.

## Contributions from the site

Members' suggestions an editor accepted, and Discover's approved findings, reach the data repository as a run file:

1. `ia api GET /api/v1/admin/opendata/export` (signed in as the administrator, the same address in a browser downloads
   it) gives the run, `YYYY-MM-DD-site-contributions-….json`. Accepted "who does what" suggestions from place guides
   come from `/api/v1/admin/opendata/guide-export` the same way ([Contributing](../../docs/contributing.md)).
2. Put it in the data repository's `runs/<year>/`, run `uv run ia-data check`, fix anything it reports, and open a pull
   request.
3. Release as above. Authority leads (`/api/v1/admin/opendata/authority-leads`) are added to `authorities/` by hand,
   from the official pages they cite.

## Discover

Discover (Admin only, on a place page) calls the model with web search. Each run is metered against the monthly AI cap:
the search fee is `ai.web_search_usd_per_1000` (default $10 per 1,000 searches), and each run is capped at 8 searches.
It runs at most once a day per place. If it returns nothing useful, check Admin › Settings › AI for the cap, and the place's queue
(`/api/v1/admin/opendata/discover/<place id>`) for what it was asked.

## When something is wrong

| Symptom | Cause | Fix |
|---|---|---|
| `/open/data/places` shows version `none` | no release bundled | `mise run opendata:pull`, commit, deploy |
| A value is missing from a place page | the place isn't in the reference yet (the sync's answer counts it under `unresolved`, with a sample) | wait for the reference to load it; the sync retries when more places arrive |
| A value shows the wrong source | fix it in the data repository with a new run (never edit a merged run), then release | |
| A ranking looks off | weights or missing data | open the place in `/places/best` and check its parts; each value links to its source |
