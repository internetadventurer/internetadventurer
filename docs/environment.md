<img src="assets/banner-environment.svg" alt="Environment: Keys in the environment, everything else in the admin." width="100%" />

Only **keys** (secrets, tokens, client ids) and a few **boot settings** live in the environment. Everything else is a
setting in Admin › Settings, stored in the database. The admin's Settings tab shows the same list live. It shows each
name as set or missing, and never a value.

**Naming:** `<SERVICE>_<THING>`, where the thing is `CLIENT_ID`, `CLIENT_SECRET`, `API_KEY`, `ACCESS_KEY_ID`,
`SECRET_ACCESS_KEY`, `WEBHOOK_SECRET`, `PUBLIC_TOKEN`, `SECRET_TOKEN` or `TOKEN`. Names that platforms and libraries
expect keep their usual form: `DATABASE_URL`, `BETTER_AUTH_*`, `CRON_SECRET`, `GITHUB_TOKEN`, `VERCEL_API_TOKEN`.

## Production (Vercel project internetadventurer-com, Production and Preview)

| Name | Kind | For | Get it from | Status (17 Nov 2026) | Do |
|---|---|---|---|---|---|
| `DATABASE_URL` | boot | the database (pooled) | Neon integration | set (integration) | — |
| `DATABASE_URL_UNPOOLED` | boot | migrations (direct) | Neon integration | set (integration) | — |
| `BETTER_AUTH_URL` | boot | the site's own address | — (`https://internetadventurer.com`) | set | — |
| `OWNER_EMAIL` | boot | the first administrator | — | set | — |
| `BETTER_AUTH_SECRET` | secret | signs sessions | `openssl rand -base64 32` | set | — |
| `CRON_SECRET` | secret | the scheduler's password | `openssl rand -base64 32` | set (Production) | — |
| `FOURSQUARE_CLIENT_ID` | secret | Foursquare sign-in | [Foursquare developer console](https://foursquare.com/developers/home) | set | — |
| `FOURSQUARE_CLIENT_SECRET` | secret | Foursquare sign-in | Foursquare developer console | set | — |
| `FOURSQUARE_WEBHOOK_SECRET` | secret | real-time check-in pushes | Foursquare developer console | set | — |
| `FOURSQUARE_PLACES_API_KEY` | secret | the paid Places API (optional) | Foursquare developer console | set as `FOURSQUARE_API_KEY_SECRET` | **create** under the new name when you next rotate it, then delete the old one |
| `RESEND_API_KEY` | secret | sending mail | [Resend API keys](https://resend.com/api-keys) | set (integration) | — |
| `S3_ACCESS_KEY_ID` | secret | the primary bucket | [R2 API tokens](https://dash.cloudflare.com/?to=/:account/r2/api-tokens), scoped to `internetadventurer` | set (renamed from `R2_ACCESS_KEY_ID`) | — |
| `S3_SECRET_ACCESS_KEY` | secret | the primary bucket | same token | set as `R2_SECRET_ACCESS_KEY` (Vercel can't rename sensitive variables) | **create** at the next rotation, then delete the old one |
| `BACKUP_S3_ACCESS_KEY_ID` | secret | the backup bucket | a second R2 token, scoped to `internetadventurer-backup` | missing | **create** (then the backup bucket checks itself and takes backups) |
| `BACKUP_S3_SECRET_ACCESS_KEY` | secret | the backup bucket | same token | missing | **create** |
| `MAPBOX_PUBLIC_TOKEN` | secret | Mapbox map styles (public `pk.` token, URL-restricted) | [Mapbox tokens](https://console.mapbox.com/account/access-tokens/) | missing (optional) | create only to offer Mapbox |
| `MAPBOX_SECRET_TOKEN` | secret | Mapbox search from the server | Mapbox tokens | missing (optional) | optional |
| `GOOGLE_CLIENT_ID` | secret | saving exports to Google Drive | [Google Cloud credentials](https://console.cloud.google.com/apis/credentials) | missing (optional) | optional |
| `GOOGLE_PLACES_API_KEY` | secret | matching places to Google place IDs | Google Cloud credentials | missing (optional) | optional |
| `FIRECRAWL_API_KEY` | secret | weekly web research | [Firecrawl keys](https://www.firecrawl.dev/app/api-keys) | set | — |
| `GITHUB_TOKEN` | secret | source in backups; starting the data jobs from Admin › Data | [GitHub fine-grained token](https://github.com/settings/personal-access-tokens) (Contents: read, Actions: write) | missing (optional) | optional |
| `VERCEL_API_TOKEN` | secret | builds, domains and billed spend in Admin | [Vercel tokens](https://vercel.com/account/settings/tokens) (read-only) | set | — |

**Safe to delete once Admin › Settings lists them as safe:** `R2_ACCOUNT_ID` and `R2_BUCKET`. On first start their
values are copied into the storage settings, and from then on the site doesn't read them. `RESEND_EMAIL_DOMAIN` is
managed by the Resend integration. It's copied into Settings › Email once and then ignored, so leave it alone. The
Neon integration's `PG*`, `POSTGRES_*` and `NEON_PROJECT_ID` are unused but harmless (`POSTGRES_URL` is a fallback for
`DATABASE_URL`).

**Development** (`vercel env pull`): `FOURSQUARE_CLIENT_ID`, `FOURSQUARE_CLIENT_SECRET`, `BETTER_AUTH_URL=http://localhost:8000`.

## Self-hosted only

| Name | For |
|---|---|
| `QUEUE_MODE=local` | background work from the database queue (set by the container image) |
| `PORT` | the port `server/node.ts` listens on (default 3000) |

## GitHub Actions (internetadventurer-operations)

| Name | Kind | For |
|---|---|---|
| `CRON_SECRET` | secret | the places job posting results to the app |
| `HF_TOKEN`, `NOMINATIM_EMAIL` | secret | open-data downloads and polite Nominatim use |
| `R2_ACCOUNT_ID` | secret | the R2 endpoint for the Protomaps job |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | secret | the Protomaps job writing `tiles/planet.pmtiles` (the older `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` still work) |
| `IA_BOT_TOKEN` | secret | pull requests that run CI (optional) |
| `TILES_BUCKET`, `UPSTREAM_REPOSITORY` | variable | set by OpenTofu (`ia/infra/github`) |

## Retired (no longer read anywhere)

`R2_ARCHIVE_BUCKET`, `R2_ARCHIVE_ACCESS_KEY_ID`, `R2_ARCHIVE_SECRET_ACCESS_KEY`, `S3_ARCHIVE_BUCKET`,
`S3_ARCHIVE_ENDPOINT`, `TILES_BUCKET` (in the app), `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `PMTILES_GLYPHS`.
These have become settings: `PMTILES_URL`, `MAIL_FROM`, `MAIL_REPLY_TO`, `RESEND_EMAIL_DOMAIN`, `GOOGLE_PLACES_DAILY_CAP`,
`FIRECRAWL_WEEKLY_CREDITS`, `IA_BURST_PER_MINUTE`, `RATE_LIMIT_SCALE`, `FOURSQUARE_VENUE_DETAILS`, `OSM_SEARCH_URL`,
`OVERPASS_URL`, `WIKIDATA_SPARQL_URL`, `BOUNDARIES_META_URL`, `FIRECRAWL_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `S3_ENDPOINT`,
`S3_BUCKET` and `S3_REGION`. Each is imported once if set; the endpoint names are still how the tests point at fakes.
