<img src="assets/banner-environment.svg" alt="Environment: Keys in the environment, everything else in the admin." width="100%" />

Only **keys** (secrets, tokens, client ids) and a few **boot settings** live in the environment. Everything else is a
setting in Admin › Settings, stored in the database. The admin's Settings tab shows the same list live. It shows each
name as set or missing, and never a value. Content is neither: page text, email wording, `llms.txt` and the other public
files, the logo and icons, and the bundled data files are edited in Admin › Content, versioned in the database (images in
the primary bucket), with the repository's files as the default.

Starting from nothing? [From zero to production](deploy-from-zero.md) creates every account and key below in order.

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
| `BETTER_AUTH_SECRET` | secret | signs sessions; also seals members' federation keys (if it changes, members get new federation keys automatically) | `openssl rand -base64 32` | set | — |
| `CRON_SECRET` | secret | the scheduler's password | `openssl rand -base64 32` | set (Production) | — |
| `FOURSQUARE_CLIENT_ID` | secret | Foursquare sign-in | [Foursquare developer console](https://foursquare.com/developers/home) | set | — |
| `FOURSQUARE_CLIENT_SECRET` | secret | Foursquare sign-in | Foursquare developer console | set | — |
| `FOURSQUARE_WEBHOOK_SECRET` | secret | real-time check-in pushes | Foursquare developer console | set | — |
| `FOURSQUARE_PLACES_API_KEY` | secret | the paid Places API (optional; paid calls stay off until Admin › Data › Paid APIs allows them) | Foursquare developer console | set | — |
| `RESEND_API_KEY` | secret | sending mail | [Resend API keys](https://resend.com/api-keys) | set (integration) | — |
| `S3_ACCESS_KEY_ID` | secret | the primary bucket, `internetadventurer` | [R2 API tokens](https://dash.cloudflare.com/?to=/:account/r2/api-tokens), scoped to `internetadventurer` | set | — |
| `S3_SECRET_ACCESS_KEY` | secret | the primary bucket | same token | set | — |
| `BACKUP_S3_ACCESS_KEY_ID` | secret | the backup bucket, `internetadventurer-backup` (long-term backups only) | a second R2 token, scoped to `internetadventurer-backup` | set | — (checked: takes the monthly and yearly backups) |
| `BACKUP_S3_SECRET_ACCESS_KEY` | secret | the backup bucket | same token | set | — |
| `MAPBOX_PUBLIC_TOKEN` | secret | Mapbox map styles (public `pk.` token, URL-restricted) | [Mapbox tokens](https://console.mapbox.com/account/access-tokens/) | missing (optional) | create only to offer Mapbox |
| `MAPBOX_SECRET_TOKEN` | secret | Mapbox search from the server | Mapbox tokens | missing (optional) | optional |
| `GOOGLE_CLIENT_ID` | secret | saving exports to Google Drive | [Google Cloud credentials](https://console.cloud.google.com/apis/credentials) | set | — |
| `GOOGLE_PLACES_API_KEY` | secret | matching places to Google place IDs (free ID lookups; paid calls stay off until Admin › Data › Paid APIs allows them) | Google Cloud credentials | set | — |
| `FIRECRAWL_API_KEY` | secret | weekly web research | [Firecrawl keys](https://www.firecrawl.dev/app/api-keys) | set | — |
| `NPS_API_KEY` | secret | US National Park Service data (parks, alerts, visitor centres) | [NPS: get an API key](https://www.nps.gov/subjects/developer/get-started.htm) (free, email only) | missing | add (Production and Preview) |
| `OPENTRIPMAP_API_KEY` | secret | ranked attractions from OpenTripMap (OpenStreetMap, Wikidata and Wikipedia) | [OpenTripMap developer site](https://dev.opentripmap.com) (free account, then the key on your profile) | missing | add (Production and Preview) |
| `OSM_CLIENT_ID`, `OSM_CLIENT_SECRET` | secret | Members link their OpenStreetMap account to become Contributors (changeset counts on `/open/impact`) | [OpenStreetMap OAuth 2 applications](https://www.openstreetmap.org/oauth2/applications): register a confidential app, scope `read_prefs`, redirect `https://internetadventurer.com/api/authentication/callback/openstreetmap` | missing | add (Production) |
| `WIKIMEDIA_CLIENT_ID`, `WIKIMEDIA_CLIENT_SECRET` | secret | Members link their Wikimedia account for Wikidata edit counts | [Wikimedia OAuth consumer registration](https://meta.wikimedia.org/wiki/Special:OAuthConsumerRegistration/propose/oauth2): OAuth 2.0, confidential, "User identity verification only", callback `https://internetadventurer.com/api/authentication/callback/wikimedia` | missing | add (Production) |
| `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | secret | Members link Strava and their activities with GPS become points (Account › Strava; hidden while these are missing). Addresses and the activities read per sync are settings (Admin › Settings: `services.strava_oauth`, `services.strava_api`, `limits.strava_activities`) | [Strava API application](https://www.strava.com/settings/api): authorization callback domain `internetadventurer.com`, callback `https://internetadventurer.com/api/authentication/callback/strava`; scopes `read,activity:read_all` are asked at linking | missing | add (Production) |
| `ANTHROPIC_API_KEY` | secret | AI trip research with Claude, under the monthly cap in Admin › Settings › AI ($20 to start). Today: the planner's "Draft the days with AI" button, shown only while this is set, the cost mode allows paid extras and the month's metered spend (`service_quota` "ai_cents", priced by the AI settings) is under the cap | [Claude Console API keys](https://console.anthropic.com/settings/keys) (set a matching spend limit there too) | missing | add (Production only) |
| `VERCEL_CLEANUP_TOKEN` | secret | the clean-up removing old Vercel deployments | [Vercel tokens](https://vercel.com/account/settings/tokens), scoped to the team, full access | missing | add to finish deleting old deployments |
| `GITHUB_TOKEN` | secret | source in backups; starting the data jobs from Admin › Data | [GitHub fine-grained token](https://github.com/settings/personal-access-tokens) (Contents: read, Actions: write) | missing (optional) | optional |
| `VERCEL_API_TOKEN` | secret | builds, domains and billed spend in Admin | [Vercel tokens](https://vercel.com/account/settings/tokens) (read-only) | set | — |

**Bucket names live in the admin:** `R2_ACCOUNT_ID` and `R2_BUCKET` are no longer read; both buckets (`internetadventurer`,
`internetadventurer-backup`), the account and the storage classes are set in Admin › Backups › Storage.

`RESEND_EMAIL_DOMAIN` is managed by the Resend integration. It's copied into Settings › Email once and then ignored, so
leave it alone. The Neon integration's `PG*`, `POSTGRES_*` and `NEON_PROJECT_ID` are unused but harmless; the integration manages them.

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
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | secret | the Protomaps and Foursquare OS Places jobs writing `tiles/` and `places/fsq-os/` in the primary bucket (only these names are read) |
| `MAPBOX_SECRET_TOKEN` | secret | the places job's opt-in permanent geocoding (optional) |
| `IA_BOT_TOKEN` | secret | pull requests that run CI (optional) |
| `TILES_BUCKET`, `UPSTREAM_REPOSITORY` | variable | set by OpenTofu (`ia/infra/github`) |
| `FSQ_DELTAS` | variable | Foursquare's own delta files for the world import, if you download them (optional; without it the job diffs releases) |

## Old names

Only current names are read, and as of 17 November 2026 only current names are set. None of these are read:
`FOURSQUARE_API_KEY_SECRET`, `R2_SECRET_ACCESS_KEY`, `R2_ACCESS_KEY_ID`, `MAPBOX_TOKEN`,
`MAPBOX_SERVER_TOKEN`, `GOOGLE_MAPS_API_KEY`, `POSTGRES_URL` (the Neon integration's copy is harmless), the `*_ARCHIVE_*` and
`AWS_*` names, `TILES_BUCKET` (in the app), `PMTILES_GLYPHS`.

These are settings now, set only in Admin › Settings or Admin › Backups › Storage, and never read from the environment; delete
any that are still set: `PMTILES_URL`, `MAIL_FROM`, `MAIL_REPLY_TO`, `GOOGLE_PLACES_DAILY_CAP`, `FIRECRAWL_WEEKLY_CREDITS`,
`IA_BURST_PER_MINUTE`, `RATE_LIMIT_SCALE`, `FOURSQUARE_VENUE_DETAILS`, `OSM_SEARCH_URL`, `OVERPASS_URL`, `WIKIDATA_SPARQL_URL`,
`BOUNDARIES_META_URL`, `FIRECRAWL_URL`, `IA_OPS_REPOSITORY`, `R2_ACCOUNT_ID`, `R2_BUCKET` (`RESEND_EMAIL_DOMAIN` belongs to the Resend
integration: leave it). `S3_ENDPOINT`, `S3_BUCKET` and `S3_REGION` only seed local development (compose) and the tests.
