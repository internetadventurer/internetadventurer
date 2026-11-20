# The external API and developer platform

An open API for places and travel: open place data for anyone, and each member's own places, check-ins, lists and trips
for the apps they authorize. The reference lives in the **developer portal** at `/developers`, rendered from the API's
own OpenAPI 3.1 document (`/api/external/v1/openapi.json`), so the docs can't drift from the code.

## How it is built

One list of operations, `server/features/extapi-spec.ts`, drives three things:

| Surface | Where | Notes |
| --- | --- | --- |
| REST | `/api/external/v1/...` | `server/routes/external.ts` registers a route per operation |
| OpenAPI 3.1 | `/api/external/v1/openapi.json` | built from the same list; the portal renders it with curl, Python and TypeScript examples |
| MCP | `POST /api/external/mcp` | stateless JSON-RPC; each operation is a tool (`listPlaces` becomes `list_places`) |

Add an operation to `OPS` and it appears in all three. The data access is in `server/features/extapi.ts`.

## Two tiers

- **Open (no credential):** `/open/search`, `/open/places/{slug}`, `/open/journeys`. Cached for five minutes, limited
  per network address like the rest of the public site.
- **Member (credential):** `/me`, `/places`, `/places.geojson`, `/checkins` (read, create, delete),
  `/checkins/places`, `/lists`, `/lists/{id}`, `/trips`, `/stats`.

## Apps and credentials

A member makes an **app** in the portal, then **credentials** for it (`ia_key_…`, shown once, stored as a SHA-256
hash). Each credential has:

- **Scopes:** `places`, `visits`, `lists`, `checkins`, `trips`, `stats` (reading) and `checkin` (checking in and
  removing check-ins made here).
- **Precision:** exact, or cities only (no coordinates or addresses).
- **A limit:** 600 requests an hour, then `429`.

Rules that hold for every credential: only the member's own data; nothing inside a privacy zone and no private homes;
check-ins made through the API are shared with nobody unless `circles` is given; revoking a credential, or deleting
its app, stops it at once. The privacy center lists every app that can read or check in. A member with an app gets the
Developer badge. Up to 10 apps a member and 10 credentials an app.

Tables: `apps`, `api_keys` (server-owned, row-level security on with no member policy).

## SDKs

`web/public/sdk/internetadventurer.py` (httpx) and `internetadventurer.ts` (fetch), served from `/sdk/`. Single files
to copy into a project; both follow pages and retry only reads. They are not published to PyPI or npm.

## Using it as the backend for another app

To replace Swarm in an app of your own: make an app and a credential with `checkins`, `places`, `lists` and `checkin`;
backfill with `GET /checkins` (follow `next_before`); keep in sync with `GET /checkins?after=<last seen time>`; write
with `POST /checkins`. History synced from Foursquare and check-ins made here come back in one list, each marked with
its `source`.
