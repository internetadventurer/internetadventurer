"""Internet Adventurer API client (Python 3.10+, needs httpx).

    from internetadventurer import Client
    ia = Client("ia_key_...")                 # or Client() for open data only
    for place in ia.places(cc="PT"):          # follows pages for you
        print(place["name"], place.get("visits"))
    ia.check_in(venue_id=place["id"], note="Back again")

Reference: https://internetadventurer.com/platform/documentation/reference
"""
from __future__ import annotations

import time
from collections.abc import Iterator
from typing import Any

import httpx

__version__ = "1.0.0"
BASE_URL = "https://internetadventurer.com/api/external/v1"


class ApiError(Exception):
    """The API said no. `status` is the HTTP status; `detail` is its message."""

    def __init__(self, status: int, detail: str) -> None:
        super().__init__(f"{status}: {detail}")
        self.status, self.detail = status, detail


class Client:
    """A small, typed-enough client. One instance per credential; safe to reuse."""

    def __init__(self, key: str | None = None, *, base_url: str = BASE_URL, timeout: float = 30, retries: int = 2) -> None:
        headers = {"User-Agent": f"internetadventurer-python/{__version__}"}
        if key:
            headers["Authorization"] = f"Bearer {key}"
        self._http = httpx.Client(base_url=base_url, headers=headers, timeout=timeout)
        self._retries = retries

    def __enter__(self) -> "Client":
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def close(self) -> None:
        self._http.close()

    def _request(self, method: str, path: str, *, params: dict[str, Any] | None = None, json: dict[str, Any] | None = None) -> Any:
        params = {k: v for k, v in (params or {}).items() if v is not None}
        for attempt in range(self._retries + 1):
            r = self._http.request(method, path, params=params, json=json)
            # only reads are retried: a check-in that timed out may still have been made
            if r.status_code >= 500 and method == "GET" and attempt < self._retries:
                time.sleep(0.5 * 2**attempt)
                continue
            if r.is_error:
                try:
                    detail = r.json().get("detail", r.text)
                except ValueError:
                    detail = r.text
                raise ApiError(r.status_code, detail)
            return r.json()
        raise AssertionError("unreachable")

    # ---- open data (no credential needed)
    def search(self, q: str, kind: str = "city") -> list[dict]:
        return self._request("GET", "/open/search", params={"q": q, "kind": kind})["places"]

    def open_place(self, slug: str) -> dict:
        return self._request("GET", f"/open/places/{slug}")

    def journeys(self, cc: str | None = None, limit: int = 20) -> list[dict]:
        return self._request("GET", "/open/journeys", params={"cc": cc, "limit": limit})["journeys"]

    # ---- your account
    def me(self) -> dict:
        return self._request("GET", "/me")

    def places(self, **filters: Any) -> Iterator[dict]:
        """Every place the credential may read. Filters: cc, category, q, since (YYYY-MM-DD)."""
        cursor = None
        while True:
            page = self._request("GET", "/places", params={**filters, "limit": 500, "cursor": cursor})
            yield from page["places"]
            cursor = page["next_cursor"]
            if not cursor:
                return

    def places_geojson(self, **filters: Any) -> dict:
        return self._request("GET", "/places.geojson", params=filters)

    def checkins(self, *, after: int | None = None, cc: str | None = None) -> Iterator[dict]:
        """Your check-ins, newest first. Pass `after` (Unix time) to fetch only what's new."""
        before = None
        while True:
            page = self._request("GET", "/checkins", params={"limit": 500, "before": before, "after": after, "cc": cc})
            yield from page["checkins"]
            before = page["next_before"]
            if not before:
                return

    def places_nearby(self, lat: float | None = None, lng: float | None = None, q: str | None = None) -> dict:
        return self._request("GET", "/checkins/places", params={"lat": lat, "lng": lng, "q": q})

    def check_in(self, *, venue_id: str | None = None, place_id: str | None = None, name: str | None = None, lat: float | None = None,
                 lng: float | None = None, note: str | None = None, circles: list[str] | None = None, utc_offset_minutes: int = 0) -> dict:
        body = {"venue_id": venue_id, "place_id": place_id, "name": name, "lat": lat, "lng": lng, "note": note,
                "circles": circles or [], "utc_offset_minutes": utc_offset_minutes}
        return self._request("POST", "/checkins", json={k: v for k, v in body.items() if v is not None})

    def delete_checkin(self, checkin_id: str) -> dict:
        return self._request("DELETE", f"/checkins/{checkin_id}")

    def lists(self) -> list[dict]:
        return self._request("GET", "/lists")["lists"]

    def list(self, list_id: str) -> dict:
        return self._request("GET", f"/lists/{list_id}")

    def trips(self) -> list[dict]:
        return self._request("GET", "/trips")["trips"]

    def stats(self) -> dict:
        return self._request("GET", "/stats")["stats"]
