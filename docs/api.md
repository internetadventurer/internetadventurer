# The external API and developer platform

An open API for places and travel: open place data for anyone, and each member's own places, check-ins, location
trail, lists and trips for the apps they authorize. The pages:

| Page | What it is |
| --- | --- |
| `/platform` | What we offer and who it's for |
| `/platform/developers` | Onboarding, use cases, OAuth, webhooks and the reference, rendered from the API's own OpenAPI 3.1 document (`/api/external/v1/openapi.json`), so the docs can't drift from the code. `/developers` redirects here |
| `/platform/developers/dashboard` | A developer's apps: lifecycle, OAuth settings, keys, usage and webhooks |
| `/platform/developers/apps` | The gallery of approved apps that chose to be listed |
| `/platform/developers/case-studies/dustinwhittle-com` | The first app's write-up (`web/src/features/platform/case-studies.ts`) |
| `/oauth/authorize` | The consent screen members see |
| Admin › Developers | Every app, the review queue and the levers |

## How it is built

One list of operations, `server/features/extapi-spec.ts`, drives three things:

| Surface | Where | Notes |
| --- | --- | --- |
| REST | `/api/external/v1/...` | `server/routes/external.ts` registers a route per operation and records every request for usage |
| OpenAPI 3.1 | `/api/external/v1/openapi.json` | built from the same list; bearer and OAuth 2 security schemes |
| MCP | `POST /api/external/mcp` | stateless JSON-RPC; each operation is a tool (`listPlaces` becomes `list_places`), except the streamed exports |

Add an operation to `OPS` and it appears in all three. The data access is in `server/features/extapi.ts`, OAuth in
`server/features/oauth.ts`, webhooks in `server/features/webhooks.ts`, and the admin and gallery in
`server/features/devadmin.ts`.

## Two tiers

- **Open (no credential):** `/open/search`, `/open/places/{slug}`, `/open/journeys`. Cached for five minutes, limited
  per network address like the rest of the public site.
- **Member (credential):** `/me`, `/places`, `/places.geojson`, `/checkins` (read, create, delete),
  `/checkins/places`, `/lists`, `/lists/{id}`, `/trips`, `/stats`, `/location/points` (read the trail, at most 31 days
  a request; add points, up to 5,000), and the streamed exports `/export/checkins.ndjson` and `/export/places.ndjson`.

## Apps

A member makes an **app** in the dashboard and gets the Developer badge. Each app has a client id (`ia_app_…`), an
optional client secret (`ia_cs_…`, for server apps; shown once), up to ten redirect addresses (https, or http on
localhost), and a state:

| State | Who can use it | Next |
| --- | --- | --- |
| development | personal keys; OAuth only for its developer | request review (needs a description, website and a redirect address) |
| review | the same | approved or rejected by an administrator; the developer can withdraw |
| approved | any member over OAuth | may be listed in the gallery |
| rejected | as development | the note says what to fix; request again |
| suspended | nobody: keys and tokens answer 403 | an administrator restores it to development |

Administrators can also **verify** an app (the allowlist: a tick on the consent screen and in the gallery, listed
first) and set its **hourly limit** (default 600 a key or token). Rejecting or suspending needs a note, which the
developer sees.

## Credentials

- **Personal keys** (`ia_key_…`, shown once, stored as a SHA-256 hash) read only their maker's data.
- **OAuth 2.1 access tokens** (`ia_at_…`, one hour) for members who connect an app on the consent screen. PKCE with
  S256 is required for every app. Refresh tokens (`ia_rt_…`) rotate on every use; presenting an old one again ends the
  grant. Codes last ten minutes and work once. A member can give less than an app asks for, never more, and
  disconnects apps in the privacy center. Discovery: `/.well-known/oauth-authorization-server` (RFC 8414) and
  `/.well-known/oauth-protected-resource` (RFC 9728); a 401 from the API carries `WWW-Authenticate` pointing at the
  latter, so MCP clients find the sign-in themselves. Token and revoke: `POST /api/oauth/token`, `/api/oauth/revoke`.

Both have **scopes**: `places`, `visits`, `lists`, `checkins`, `trips`, `stats`, `location` (reading), `checkin`
(checking in and removing check-ins made here) and `location.write` (adding points); and a **precision**: exact, or
cities only (no coordinates or addresses).

Rules that hold for every credential: only the connected member's data; nothing inside a privacy zone and no private
homes; check-ins made through the API are shared with nobody unless `circles` is given; revoking a key, disconnecting
an app, or deleting it stops it at once.

## Webhooks

Up to five endpoints an app, each subscribed to events: `checkin.created`, `checkin.deleted`, `checkins.synced`,
`location.added` (and `ping` from the dashboard's Send test). An event goes to an app only for members whose key or
grant holds the event's scope. Payloads are thin (ids and counts); apps read the data through the API.

Signed the Standard Webhooks way: `webhook-id`, `webhook-timestamp`, `webhook-signature: v1,<base64 HMAC-SHA256 of
id.timestamp.body>` with the endpoint's `whsec_…` secret (sealed at rest). A delivery that doesn't get a 2xx within ten
seconds is retried after 1 minute, 5, 30, 2 hours, 6 and 24, then marked failed. The dashboard shows each delivery
(payload, status, the response body) and can redeliver it. Retries run in the system cron
(`server/routes/system.ts`).

## Usage analytics

Every external request is recorded: `api_usage` (one row a day per app, operation and status, with a count and total
milliseconds) and `api_requests` (the last seven days, for the dashboard's request log). The dashboard shows requests
by day, endpoint and status and the error rate; Admin › Developers shows the same for the whole platform and for the
open API.

Tables (all server-owned, row-level security on with no member policy): `apps`, `api_keys`, `oauth_codes`,
`oauth_grants`, `oauth_refresh_used`, `webhooks`, `webhook_deliveries`, `api_usage`, `api_requests`.

## SDKs

`web/public/sdk/internetadventurer.py` (httpx) and `internetadventurer.ts` (fetch), served from `/sdk/`. Single files
to copy into a project; both follow pages and retry only reads. They are not published to PyPI or npm.

## Using it as the backend for another app

To replace Swarm in an app of your own (what dustinwhittle.com does): make an app, connect over OAuth with
`checkins`, `places` and, to send location, `location.write`; backfill with `GET /checkins` (follow `next_before`);
keep in sync with `GET /checkins?after=<last seen time>`, woken by the `checkin.created` and `checkins.synced`
webhooks; send points with `POST /location/points`. History synced from Foursquare keeps Foursquare's check-in ids and
comes back in one list with check-ins made here, each marked with its `source`.
