<img src="assets/banner-api.svg" alt="The API: open data, your own history, and apps that act for you." width="100%" />

# The external API and developer platform

An open API for places and travel: open place data for anyone, and each member's own places, check-ins, location
trail, lists and trips for the apps they authorize.

## The pages

One section, `/platform`, with the site's width and header, a sub-navigation and a **Dashboard** button on every page
(`web/src/features/platform/shell.tsx`):

| Page | What it is |
| --- | --- |
| `/platform` | The landing page: code showing the API at work, what it can do (everything the site does), use cases (each naming the parts of the API it uses), Get started, what we offer, our promises and the showcase |
| `/platform/documentation` | Getting started: base URL and versions, credentials, scopes and precision, OAuth 2.1, requests and errors, rate limits, idempotency, MCP and the client libraries |
| `/platform/documentation/quickstart` | Five steps from no account to reading and writing your own data |
| `/platform/documentation/libraries` | The client libraries: install, use, errors, pages, retries and idempotency, per language, with downloads and the Postman collection |
| `/platform/documentation/reference` | Every operation, rendered from the OpenAPI 3.1 document (`/api/external/v1/openapi.json`) so the docs can't drift from the code: a filterable list on the left, the operation and its parameters in the middle, and a dark panel with the example in seven languages, the response and a live console |
| `/platform/documentation/examples` | Recipes: incremental sync, connecting a member, checking in, sending location, export, verifying a webhook, searching and filtering a history, proposing corrections, and mirroring the site in your own app |
| `/platform/documentation/webhooks` | Every event (from the document's `webhooks`), the payload, the signing secret, verifying and retries |
| `/platform/guidelines` | The app guidelines and developer terms, versioned |
| `/platform/gallery` | Approved apps that chose to be listed, filtered by category |
| `/platform/case-studies/dustinwhittle-com` | The first app's write-up (`web/src/features/platform/case-studies.ts`) |
| `/platform/dashboard` | A developer's apps, as a list |
| `/platform/dashboard/new` | The new-app wizard: name, listing (category, description, website, logo), policies (privacy policy, terms), sign-in (redirect URIs) |
| `/platform/dashboard/apps/{id}` | One app, with breadcrumbs back to the dashboard and tabs: Overview, Credentials, Webhooks, Usage, Settings |
| `/oauth/authorize` | The consent screen members see, with the app's category, privacy policy and terms |
| Account › Connected apps | A member's connected apps (also in the privacy center), with Disconnect |
| Account › Suggestions | Changes apps proposed to the member's places and check-ins, to accept or decline |
| Admin › Developers | Every app, the review queue (a badge on Admin's menu) and the levers |

Code examples are highlighted
with Shiki (`web/src/lib/highlight.ts`: grammars loaded on first use, a small built-in Ruby grammar, HTTP as plain
text, the JavaScript regex engine), and each has a copy button.

### The platform's frontend, in the code

| Part | Where | What it holds |
| --- | --- | --- |
| The frame | `web/src/features/platform/shell.tsx` | `P` (every path), `PlatformPage` (poster header, breadcrumbs, the sub-navigation, the Dashboard button), `DocSection`, `GUIDELINES_VERSION` |
| Code | `web/src/features/platform/code.tsx` · `snippets.ts` | `Code`, `CodeTabs` (the chosen language holds across the page), `CopyButton`; each operation's example in seven languages, written with the libraries |
| Secrets and parts | `secret.tsx` · `parts.tsx` · `case-studies.ts` | the one-time secret dialog; app logos and usage charts; the case studies |
| Pages | `web/src/routes/Platform.tsx` · `PlatformDocs.tsx` · `PlatformGuidelines.tsx` · `DevDashboard.tsx` | the landing, gallery and case studies · the documentation (getting started, quick start, libraries, reference with its console, examples, webhooks) · the guidelines · the dashboard and wizard |
| Data | `/api/external/v1/openapi.json` | the reference and the libraries page read the live document (`useSpec()`), so they show what the API answers |
| Routes | `web/src/router.tsx` | every `/platform…` path and the redirects from the old ones |

To add a page: a path in `P`, a component in one of the route files using `PlatformPage`, the route in
`router.tsx`, a link in the sub-navigation (`shell.tsx`), and a line in the table above. The browser journey in
`e2e/journeys.spec.ts` (search "developer") walks the section end to end.

## How it is built

One list of operations, `server/features/extapi-spec.ts`, drives three things (and, through the OpenAPI document,
the client libraries and the Postman collection):

| Surface | Where | Notes |
| --- | --- | --- |
| REST | `/api/external/v1/...` | `server/routes/external.ts` registers a route per operation and records every request for usage |
| OpenAPI 3.1 | `/api/external/v1/openapi.json` | built from the same list; bearer and OAuth 2 security schemes |
| MCP | `POST /api/external/mcp` | stateless JSON-RPC (protocol 2025-06-18 or 2025-03-26, batches of up to 10); each operation is a tool (`listPlaces` becomes `list_places`), except the streamed exports and privacy zones. `tools/list` shows only what the credential's scopes allow; a call without a credential answers 401, one without the scope 403 `insufficient_scope`, both with `WWW-Authenticate`. Edits and deletes are marked destructive |

Add an operation to `OPS` and it appears in all three. The data access is in `server/features/extapi.ts`, OAuth in
`server/features/oauth.ts`, webhooks in `server/features/webhooks.ts`, and the admin and gallery in
`server/features/devadmin.ts`.

## Two tiers

- **Open (no credential):** `/open/search`, `/open/places/{slug}`, `/open/journeys`. Cached for five minutes, limited
  per network address like the rest of the public site.
- **Member (credential):** everything in [What the API can do](#what-the-api-can-do); the location trail is read at
  most 31 days a request and takes up to 5,000 points a request.

## Apps

Any member can make an **app** in the dashboard's wizard and gets the Developer badge. Each app has a client id
(`ia_app_` and 32 random hex characters: 128 bits that say nothing about the app or its owner), an optional client
secret (`ia_cs_…`, for server apps), up to ten redirect URIs (see [Credentials](#credentials)), a listing (tagline,
description, website, a category from a fixed list, a logo), links to its own privacy policy and terms of service, and
a state:

| State | Who can use it | Next |
| --- | --- | --- |
| development | personal keys; OAuth only for its developer | request review: needs the description, website, category, logo, privacy policy, terms and a redirect URI, and accepting the current app guidelines (`GUIDELINES_VERSION`) |
| review | the same | approved or rejected by an administrator; the developer can withdraw |
| approved | any member over OAuth | may be listed in the gallery |
| rejected | as development | the note says what to fix; request again |
| suspended | nobody: keys and tokens answer 403 | an administrator restores it to development |

Approving needs the privacy policy, the terms and the accepted guidelines; Admin › Developers shows them as a
checklist with links. Administrators can also **verify** an app (the allowlist: a tick on the consent screen and in the
gallery, listed first) and set its **hourly limit** (default 600 a key or token). Rejecting or suspending needs a note, which the
developer sees.

## Credentials

- **Personal keys** (`ia_key_…`, stored as a SHA-256 hash) read only their maker's data.
- **Showing secrets:** a new key or client secret opens in a dialog with a one-click copy and the warning that this is
  the only time it can be seen (`web/src/features/platform/secret.tsx`); the dialog won't close by accident before
  it's copied. Webhook signing secrets are sealed rather than hashed (we sign with them), so the developer can show
  one again from the Webhooks tab.
- **OAuth 2.1 access tokens** (`ia_at_…`, one hour) for members who connect an app on the consent screen. PKCE with
  S256 is required for every app. Redirect URIs are https, http on localhost, a reverse-domain app scheme for native
  apps (`com.example.app:/oauth`, RFC 8252) or, for Expo Go while developing, `exp://` on the local network; an app
  without a client secret is a public client (our own phone app, `apps/mobile/`, is one). Refresh tokens (`ia_rt_…`) rotate on every use; presenting an old one again ends the
  grant. Codes last ten minutes and work once. A member can give less than an app asks for, never more, and
  disconnects apps from Account (or the privacy center), which sends the app an `app.disconnected` webhook.
  Discovery: `/.well-known/oauth-authorization-server` (RFC 8414) and `/.well-known/oauth-protected-resource` (RFC 9728); a 401 from the API carries `WWW-Authenticate` pointing at the
  latter, so MCP clients find the sign-in themselves. Token and revoke: `POST /api/oauth/token`, `/api/oauth/revoke`.

Both have **scopes**: `places`, `visits`, `lists`, `checkins`, `trips`, `stats`, `location`, `circles`, `privacy`
(reading; `privacy` also adds and removes privacy zones), `journeys`, `checkin` (checking in, and editing or removing
check-ins made here), `location.write` (adding points), `lists.write` (creating and editing lists made here),
`trips.write` (renaming trips) and `proposals` (suggesting changes for the member to accept); and a **precision**:
exact, or cities only (no coordinates or addresses).

## What the API can do

Everything a member can do in the site, behind those scopes (`server/features/extapi.ts` and `extapi2.ts`; the
operations and their examples are in `extapi-spec.ts`, which builds the OpenAPI document, the reference pages, the
MCP tools and the SDKs):

- **Check-ins:** list, search and filter (`q` over the note and place name, `city`, `category`, `cc`, `from`/`to`
  days, `near=lat,lng` with `radius_km`, `source`, `with`), get one, check in, edit one made here (`PATCH`: note, time,
  place), remove one made here. Check-ins from Foursquare are its records and change there.
- **Places:** list, get one, nearby; **lists:** read, and create, rename, delete, add and remove places for lists made
  here (`ia_l_…`); **trips:** list, get one with its check-in ids, rename; **stats**, **days per country** by year,
  **visits** by month, the **location trail**; **circles**; **privacy zones**; **journeys**; and the export streams.
- **The map and patterns:** `GET /map` (your visited, saved, still-to-visit and rated places in a box, plus the
  community's places, busy areas and live activity, each community cell or place only with at least 3 people),
  `GET /haunts` (your most visited places with when you usually go, your kinds of place, cities and week by hour),
  `GET /popular` (this week, month or year, with everyone or yours) and `GET /feed` (the social timeline).
- **Proposals** are how an app changes what it doesn't own: `POST /places/{id}/proposals` (name, category, address,
  city, postal code, country, position, website) and `POST /checkins/{id}/proposals` (note, time, offset, place) wait
  in the member's Account › Suggestions; nothing changes until they accept, and the app hears `proposal.decided`
  either way. `GET /proposals` lists the app's proposals to this member. At most 100 wait per app and member. Table:
  `proposals`.

Rules that hold for every credential: only the connected member's data; no private homes; and near home, what the
member chose in Privacy Center › Near home: their privacy zones left out (the default), a wider area around them left
out too, or nothing. Places, check-ins, stats, haunts, the map and popular all take `privacy=filtered` (the default) or
`privacy=raw`, which answers 403 unless the member allows apps the unfiltered view. Stats under a filter are counted
from the check-ins it keeps; check-ins made through the API are shared with nobody unless `circles` is given; revoking a key, disconnecting
an app, or deleting it stops it at once.

## Requests and answers

- **Errors** are problem details (RFC 9457, `application/problem+json`) with `detail`, often a `hint`, and the request
  id, which every answer also carries as `X-Request-Id`.
- **Rate limits:** every credentialed answer carries the IETF `RateLimit-Policy` (`"hourly";q=600;w=3600`) and
  `RateLimit` (`"hourly";r=<left>;t=<seconds to reset>`) headers; a 429 adds `Retry-After`. CORS exposes them.
- **Idempotency:** a `POST` with an `Idempotency-Key` header is answered once and replayed for 24 hours
  (`Idempotent-Replayed: true`); the same key with a different body is a 422. Stored in `api_idempotency`, swept by
  the cron.
- **Versions:** `/api/external/v1`; changes inside v1 only add things.

## Webhooks

Up to five endpoints an app, each subscribed to events: `checkin.created`, `checkin.deleted`, `checkins.synced`,
`location.added`, `proposal.decided`, `app.disconnected` (and `ping` from the dashboard's Send test). An event goes to an app only for
members whose key or grant holds the event's scope; `app.disconnected` and `proposal.decided` go to the app they concern. Payloads are thin
(ids and counts) and name the member by the handle `GET /me` returns (`member.handle`); apps read the data through the
API. The OpenAPI document lists every event under `webhooks`.

A member can add up to three endpoints of their own, with no app (Account › Live updates to your site,
`/api/v1/account/callbacks`): they hear `checkin.created`, `checkin.deleted`, `checkins.synced` and `location.added`
about their own account, signed and retried the same way. In the `webhooks` table such an endpoint has `user_id` set
and no `app_id` (never both).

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
`oauth_grants`, `oauth_refresh_used`, `webhooks`, `webhook_deliveries`, `api_usage`, `api_requests`, `api_idempotency`,
`proposals`.

## Client libraries, curl and Postman

Seven, generated from the OpenAPI document by `scripts/sdks.ts`: packages for npm, PyPI, Packagist, Go and RubyGems in
`sdks/`, and the same clients as single files to download from `/sdk/` (`web/public/sdk/`), with every operation as a
curl command, a Postman collection and a snapshot of `openapi.json`. Each is a hand-written core (bearer token,
retries for 429 and 5xx that honour `Retry-After`, an `Idempotency-Key` on every POST, PATCH retried only on 429,
problem details raised as an error with the request id, pages followed by the `…All` methods, NDJSON exports
streamed) and one method per operation named after its `operationId`. How they're made, tested, versioned and
released: [Client libraries](sdks.md). For developers: `/platform/documentation/libraries` and each package's README.

After changing an operation run `mise run sdk`; `tests/sdks.test.ts` fails while any file is stale, and also runs the
Node client end to end against the API. They aren't on the registries yet: [releasing them](../ops/docs/release-sdks.md).

The reference (`/platform/documentation/reference`) shows each operation's example in all seven, written with these
libraries (`web/src/features/platform/snippets.ts`), beside its response and a live console that sends the request
with a key the developer pastes (kept in the page's memory only).

## Using it as the backend for another app

To replace Swarm in an app of your own (what dustinwhittle.com does): make an app, connect over OAuth with
`checkins`, `places` and, to send location, `location.write`; backfill with `GET /checkins` (follow `next_before`);
keep in sync with `GET /checkins?after=<last seen time>`, woken by the `checkin.created` and `checkins.synced`
webhooks; send points with `POST /location/points`. History synced from Foursquare keeps Foursquare's check-in ids and
comes back in one list with check-ins made here, each marked with its `source`.

Read next: [Client libraries](sdks.md) · [The phone app](mobile.md) · [Architecture](architecture.md) · [Development](development.md)
