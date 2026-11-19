# The external API

Read your own places from your other apps: a personal site, a script, a dashboard. Like a library card rather than a
house key, a key reads only what you allow, and you can cancel it at any time. Code: `server/features/extapi.ts`,
`server/routes/external.ts`.

## Keys

Make a key in **Privacy center › Apps that can read**. You choose:

- **What it may read:** `places` (where you've checked in), `visits` (how often, first and last date), `lists` (your
  lists and saved places).
- **How precisely:** exact places, or cities only (no coordinates or addresses).

The key (`ia_key_…`) is shown once; only its SHA-256 hash is stored. Revoking it stops it at once. Up to 10 keys.

## Rules

- Read-only, and only your own data.
- A place inside one of your privacy zones, or a private home, is never returned.
- Dates are days, never times. Notes on check-ins and who you were with are not exposed.
- 600 requests an hour per key (then `429`). Responses are never cached (`Cache-Control: private, no-store`).
- Any origin may call it (`Access-Control-Allow-Origin: *`); no cookies are read. Keep the key on a server, not in a
  page's JavaScript, unless it is a cities-only key you are happy to publish.

## Endpoints

Base: `https://internetadventurer.com/api/external/v1`. Send `Authorization: Bearer ia_key_…`.

| Endpoint | Scope | Returns |
| --- | --- | --- |
| `GET /me` | any | `handle`, `name`, the key's `scopes`, `precision` and limits |
| `GET /places` | `places` | `{ places: [...], next_cursor }`, ordered by id |
| `GET /places.geojson` | `places`, exact precision | the same page as a GeoJSON `FeatureCollection` of points |
| `GET /lists` | `lists` | `{ lists: [{ id, name, description, kind, places }] }` |
| `GET /lists/:id` | `lists` | `{ list, places: [...] }`, each place with its `note` |

`/places` and `/places.geojson` take `cc` (two-letter country), `category`, `q` (name contains), `since` (`YYYY-MM-DD`,
last visit on or after), `limit` (1 to 500, default 100) and `cursor` (the previous page's `next_cursor`).

A place: `id`, `name`, `category`, `city`, `region`, `country`, `cc`; with exact precision also `lat`, `lng`,
`address`; with the `visits` scope also `visits`, `first_visit`, `last_visit`.

Errors are `{ "detail": "..." }` with `401` (no or bad key), `403` (the key can't read that), `404` or `429`.

## Example

```python
import httpx

def all_places(key: str, **filters) -> list[dict]:
    """Every place the key may read, following the cursor."""
    places, cursor = [], None
    with httpx.Client(base_url="https://internetadventurer.com/api/external/v1",
                      headers={"Authorization": f"Bearer {key}"}, timeout=30) as api:
        while True:
            page = api.get("/places", params={**filters, "limit": 500, **({"cursor": cursor} if cursor else {})})
            page.raise_for_status()
            body = page.json()
            places += body["places"]
            cursor = body["next_cursor"]
            if not cursor:
                return places

import os

portugal = all_places(os.environ["IA_KEY"], cc="PT")
```
