"""Internet Adventurer API client (Python 3.11+, needs httpx). Generated from the OpenAPI document by scripts/sdks.ts.

    from internetadventurer import Client
    with Client(os.environ["IA_TOKEN"]) as ia:
        for k in ia.list_checkins_all(q="coffee"):     # follows pages for you
            print(k["place"]["name"])
        ia.propose_place_change(place_id, changes={"name": "Café Central"}, note="Renamed in 2026")

Reference: https://internetadventurer.com/platform/documentation/reference
"""
from __future__ import annotations

import json
import time
import uuid
from collections.abc import Iterator
from typing import Any

import httpx

__version__ = "2.0.0"
BASE_URL = "https://internetadventurer.com/api/external/v1"


class ApiError(Exception):
    """The API said no: an RFC 9457 problem. `status`, `title`, `detail`, `hint` and `request_id` say why."""

    def __init__(self, status: int, body: dict[str, Any], request_id: str | None = None) -> None:
        super().__init__(f"{status}: {body.get('detail') or body.get('title') or 'request failed'}")
        self.status, self.body = status, body
        self.title, self.detail, self.hint = body.get("title"), body.get("detail"), body.get("hint")
        self.request_id = body.get("request_id") or request_id


def _clean(d: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in d.items() if v is not None}


class Client:
    """One instance per credential; safe to reuse. Retries 429 and 5xx with backoff (honouring Retry-After); every POST
    carries an Idempotency-Key, so a retried write acts once."""

    def __init__(self, token: str | None = None, *, base_url: str = BASE_URL, timeout: float = 30, max_retries: int = 2) -> None:
        headers = {"User-Agent": f"internetadventurer-python/{__version__}", "Accept": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        self._http = httpx.Client(base_url=base_url, headers=headers, timeout=timeout)
        self._retries = max_retries

    def __enter__(self) -> "Client":
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def close(self) -> None:
        self._http.close()

    def _send(self, method: str, path: str, params: dict[str, Any] | None = None, body: dict[str, Any] | None = None, stream: bool = False) -> httpx.Response:
        headers = {"Idempotency-Key": str(uuid.uuid4())} if method == "POST" else {}
        for attempt in range(self._retries + 1):
            req = self._http.build_request(method, path, params=_clean(params or {}), json=_clean(body) if body is not None else None, headers=headers)
            r = self._http.send(req, stream=stream)
            if r.is_success:
                return r
            again = attempt < self._retries and (r.status_code == 429 or (r.status_code >= 500 and method != "PATCH"))
            if not again:
                r.read()
                try:
                    problem = r.json()
                except ValueError:
                    problem = {"detail": r.text}
                raise ApiError(r.status_code, problem, r.headers.get("x-request-id"))
            r.close()
            wait = r.headers.get("retry-after")
            time.sleep(min(float(wait), 60) if wait and wait.isdigit() else 0.5 * 2**attempt)
        raise AssertionError("unreachable")

    def request(self, method: str, path: str, params: dict[str, Any] | None = None, body: dict[str, Any] | None = None) -> Any:
        r = self._send(method, path, params, body)
        return None if r.status_code == 204 else r.json()

    def paginate(self, path: str, params: dict[str, Any], cursor: str, next_key: str, items: str) -> Iterator[dict[str, Any]]:
        params = dict(params)
        while True:
            page = self.request("GET", path, params)
            yield from page.get(items) or []
            if page.get(next_key) is None:
                return
            params[cursor] = page[next_key]

    def stream(self, path: str, params: dict[str, Any] | None = None) -> Iterator[dict[str, Any]]:
        r = self._send("GET", path, params, stream=True)
        try:
            for line in r.iter_lines():
                if line.strip():
                    yield json.loads(line)
        finally:
            r.close()

    def search_open_places(self, *, q: str, kind: str | None = None) -> Any:
        """Search the open place reference. No credential needed. GET /open/search"""
        return self.request("GET", f"/open/search", {"q": q, "kind": kind})

    def get_open_place(self, slug: str) -> Any:
        """One place's page: facts with their sources. No credential needed. GET /open/places/{slug}"""
        return self.request("GET", f"/open/places/{slug}")

    def list_open_journeys(self, *, cc: str | None = None, limit: int | None = None) -> Any:
        """Published journeys. No credential needed. GET /open/journeys"""
        return self.request("GET", f"/open/journeys", {"cc": cc, "limit": limit})

    def get_me(self) -> Any:
        """What this credential may do. GET /me"""
        return self.request("GET", f"/me")

    def list_places(self, *, cc: str | None = None, category: str | None = None, q: str | None = None, since: str | None = None, limit: int | None = None, cursor: str | None = None, privacy: str | None = None) -> Any:
        """Places you've checked in at. Scope: places. GET /places"""
        return self.request("GET", f"/places", {"cc": cc, "category": category, "q": q, "since": since, "limit": limit, "cursor": cursor, "privacy": privacy})

    def list_places_all(self, *, cc: str | None = None, category: str | None = None, q: str | None = None, since: str | None = None, limit: int | None = None, cursor: str | None = None, privacy: str | None = None) -> Iterator[dict[str, Any]]:
        """Every item of list_places, following pages."""
        return self.paginate(f"/places", {"cc": cc, "category": category, "q": q, "since": since, "limit": limit, "cursor": cursor, "privacy": privacy}, "cursor", "next_cursor", "places")

    def list_places_geo_json(self, *, cc: str | None = None, category: str | None = None, q: str | None = None, since: str | None = None, limit: int | None = None, cursor: str | None = None) -> Any:
        """The same places as GeoJSON points. Scope: places. GET /places.geojson"""
        return self.request("GET", f"/places.geojson", {"cc": cc, "category": category, "q": q, "since": since, "limit": limit, "cursor": cursor})

    def list_places_geo_json_all(self, *, cc: str | None = None, category: str | None = None, q: str | None = None, since: str | None = None, limit: int | None = None, cursor: str | None = None) -> Iterator[dict[str, Any]]:
        """Every item of list_places_geo_json, following pages."""
        return self.paginate(f"/places.geojson", {"cc": cc, "category": category, "q": q, "since": since, "limit": limit, "cursor": cursor}, "cursor", "next_cursor", "features")

    def list_checkins(self, *, limit: int | None = None, privacy: str | None = None, before: int | None = None, after: int | None = None, cc: str | None = None, q: str | None = None, city: str | None = None, category: str | None = None, from_: str | None = None, to: str | None = None, near: str | None = None, radius_km: float | None = None, source: str | None = None, with_: str | None = None) -> Any:
        """Your check-in history, newest first. Scope: checkins. GET /checkins"""
        return self.request("GET", f"/checkins", {"limit": limit, "privacy": privacy, "before": before, "after": after, "cc": cc, "q": q, "city": city, "category": category, "from": from_, "to": to, "near": near, "radius_km": radius_km, "source": source, "with": with_})

    def list_checkins_all(self, *, limit: int | None = None, privacy: str | None = None, before: int | None = None, after: int | None = None, cc: str | None = None, q: str | None = None, city: str | None = None, category: str | None = None, from_: str | None = None, to: str | None = None, near: str | None = None, radius_km: float | None = None, source: str | None = None, with_: str | None = None) -> Iterator[dict[str, Any]]:
        """Every item of list_checkins, following pages."""
        return self.paginate(f"/checkins", {"limit": limit, "privacy": privacy, "before": before, "after": after, "cc": cc, "q": q, "city": city, "category": category, "from": from_, "to": to, "near": near, "radius_km": radius_km, "source": source, "with": with_}, "before", "next_before", "checkins")

    def check_in(self, *, venue_id: str | None = None, place_id: str | None = None, name: str | None = None, lat: float | None = None, lng: float | None = None, note: str | None = None, circles: list[Any] | None = None, utc_offset_minutes: int | None = None) -> Any:
        """Check in. Scope: checkin. POST /checkins"""
        return self.request("POST", f"/checkins", None, {"venue_id": venue_id, "place_id": place_id, "name": name, "lat": lat, "lng": lng, "note": note, "circles": circles, "utc_offset_minutes": utc_offset_minutes})

    def find_places_to_check_in(self, *, lat: float | None = None, lng: float | None = None, q: str | None = None) -> Any:
        """Places near a point, to check in at. Scope: checkin. GET /checkins/places"""
        return self.request("GET", f"/checkins/places", {"lat": lat, "lng": lng, "q": q})

    def delete_checkin(self, id: str) -> Any:
        """Remove a check-in made here. Scope: checkin. DELETE /checkins/{id}"""
        return self.request("DELETE", f"/checkins/{id}")

    def get_checkin(self, id: str) -> Any:
        """One check-in. Scope: checkins. GET /checkins/{id}"""
        return self.request("GET", f"/checkins/{id}")

    def update_checkin(self, id: str, *, note: str | None = None, at: str | None = None, utc_offset_minutes: int | None = None, venue_id: str | None = None) -> Any:
        """Edit a check-in made here. Scope: checkin. PATCH /checkins/{id}"""
        return self.request("PATCH", f"/checkins/{id}", None, {"note": note, "at": at, "utc_offset_minutes": utc_offset_minutes, "venue_id": venue_id})

    def list_lists(self) -> Any:
        """Your lists and saved places. Scope: lists. GET /lists"""
        return self.request("GET", f"/lists")

    def create_list(self, *, name: str | None = None, description: str | None = None) -> Any:
        """Create a list. Scope: lists.write. POST /lists"""
        return self.request("POST", f"/lists", None, {"name": name, "description": description})

    def get_list(self, id: str) -> Any:
        """One list's places. Scope: lists. GET /lists/{id}"""
        return self.request("GET", f"/lists/{id}")

    def update_list(self, id: str, *, name: str | None = None, description: str | None = None) -> Any:
        """Rename or describe a list made here. Scope: lists.write. PATCH /lists/{id}"""
        return self.request("PATCH", f"/lists/{id}", None, {"name": name, "description": description})

    def delete_list(self, id: str) -> Any:
        """Delete a list made here. Scope: lists.write. DELETE /lists/{id}"""
        return self.request("DELETE", f"/lists/{id}")

    def list_trips(self) -> Any:
        """Trips found in your history. Scope: trips. GET /trips"""
        return self.request("GET", f"/trips")

    def list_trail(self, *, from_: int | None = None, to: int | None = None, limit: int | None = None) -> Any:
        """Your GPS trail. Scope: location. GET /location/points"""
        return self.request("GET", f"/location/points", {"from": from_, "to": to, "limit": limit})

    def list_trail_all(self, *, from_: int | None = None, to: int | None = None, limit: int | None = None) -> Iterator[dict[str, Any]]:
        """Every item of list_trail, following pages."""
        return self.paginate(f"/location/points", {"from": from_, "to": to, "limit": limit}, "from", "next_from", "points")

    def add_trail(self, *, points: list[Any] | None = None, source: str | None = None) -> Any:
        """Add points to your trail. Scope: location.write. POST /location/points"""
        return self.request("POST", f"/location/points", None, {"points": points, "source": source})

    def export_checkins(self) -> Iterator[dict[str, Any]]:
        """Every check-in, as NDJSON. Scope: checkins. GET /export/checkins.ndjson"""
        return self.stream(f"/export/checkins.ndjson")

    def export_places(self) -> Iterator[dict[str, Any]]:
        """Every place, as NDJSON. Scope: places. GET /export/places.ndjson"""
        return self.stream(f"/export/places.ndjson")

    def get_stats(self, *, privacy: str | None = None) -> Any:
        """Your totals. Scope: stats. GET /stats"""
        return self.request("GET", f"/stats", {"privacy": privacy})

    def get_haunts(self, *, privacy: str | None = None, days: int | None = None, limit: int | None = None) -> Any:
        """Your haunts: most common places and when you go. Scope: stats. GET /haunts"""
        return self.request("GET", f"/haunts", {"privacy": privacy, "days": days, "limit": limit})

    def get_map(self, *, bbox: str, layers: str | None = None, privacy: str | None = None) -> Any:
        """The map around a box: your layers and the community's. Scope: places. GET /map"""
        return self.request("GET", f"/map", {"bbox": bbox, "layers": layers, "privacy": privacy})

    def get_popular(self, *, period: str | None = None, scope: str | None = None, limit: int | None = None, offset: int | None = None, privacy: str | None = None) -> Any:
        """The most popular places this week, month or year. Scope: stats. GET /popular"""
        return self.request("GET", f"/popular", {"period": period, "scope": scope, "limit": limit, "offset": offset, "privacy": privacy})

    def get_feed(self) -> Any:
        """The social timeline. Scope: circles. GET /feed"""
        return self.request("GET", f"/feed")

    def propose_checkin_change(self, id: str, *, changes: dict[str, Any] | None = None, note: str | None = None) -> Any:
        """Propose a change to a check-in. Scope: proposals. POST /checkins/{id}/proposals"""
        return self.request("POST", f"/checkins/{id}/proposals", None, {"changes": changes, "note": note})

    def get_place(self, id: str) -> Any:
        """One place. Scope: places. GET /places/{id}"""
        return self.request("GET", f"/places/{id}")

    def propose_place_change(self, id: str, *, changes: dict[str, Any] | None = None, note: str | None = None) -> Any:
        """Propose a correction to a place. Scope: proposals. POST /places/{id}/proposals"""
        return self.request("POST", f"/places/{id}/proposals", None, {"changes": changes, "note": note})

    def list_proposals(self, *, state: str | None = None) -> Any:
        """Your app's proposals to this member, and their answers. Scope: proposals. GET /proposals"""
        return self.request("GET", f"/proposals", {"state": state})

    def add_list_place(self, id: str, *, place_id: str | None = None, note: str | None = None) -> Any:
        """Add a place to a list. Scope: lists.write. POST /lists/{id}/places"""
        return self.request("POST", f"/lists/{id}/places", None, {"place_id": place_id, "note": note})

    def remove_list_place(self, id: str, place_id: str) -> Any:
        """Take a place off a list. Scope: lists.write. DELETE /lists/{id}/places/{place_id}"""
        return self.request("DELETE", f"/lists/{id}/places/{place_id}")

    def get_trip(self, id: str) -> Any:
        """One trip, with its check-in ids (with the checkins scope). Scope: trips. GET /trips/{id}"""
        return self.request("GET", f"/trips/{id}")

    def rename_trip(self, id: str, *, name: str | None = None) -> Any:
        """Rename a trip. Scope: trips.write. PATCH /trips/{id}"""
        return self.request("PATCH", f"/trips/{id}", None, {"name": name})

    def get_country_days(self) -> Any:
        """Days per country, year by year. Scope: stats. GET /stats/countries"""
        return self.request("GET", f"/stats/countries")

    def list_visits(self, *, month: str | None = None) -> Any:
        """Visits found in your location history, by month. Scope: location. GET /visits"""
        return self.request("GET", f"/visits", {"month": month})

    def list_circles(self) -> Any:
        """Your circles and who is in each. Scope: circles. GET /circles"""
        return self.request("GET", f"/circles")

    def list_privacy_zones(self) -> Any:
        """Your privacy zones. Scope: privacy. GET /privacy-zones"""
        return self.request("GET", f"/privacy-zones")

    def add_privacy_zone(self, *, name: str | None = None, lat: float | None = None, lng: float | None = None, radius_m: int | None = None) -> Any:
        """Add a privacy zone. Scope: privacy. POST /privacy-zones"""
        return self.request("POST", f"/privacy-zones", None, {"name": name, "lat": lat, "lng": lng, "radius_m": radius_m})

    def delete_privacy_zone(self, id: str) -> Any:
        """Remove a privacy zone. Scope: privacy. DELETE /privacy-zones/{id}"""
        return self.request("DELETE", f"/privacy-zones/{id}")

    def list_my_journeys(self) -> Any:
        """Your journeys and where each stands. Scope: journeys. GET /journeys"""
        return self.request("GET", f"/journeys")
