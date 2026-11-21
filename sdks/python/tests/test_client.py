"""The client against a stand-in of the API (httpx.MockTransport)."""
import httpx
import pytest

from internetadventurer import ApiError, Client


def make() -> tuple[Client, list[httpx.Request]]:
    seen: list[httpx.Request] = []
    tries = {"stats": 0}

    def handler(r: httpx.Request) -> httpx.Response:
        seen.append(r)
        if r.url.path.endswith("/checkins"):
            return httpx.Response(200, json={"checkins": [{"id": "b"}], "next_before": None} if "before" in r.url.params else {"checkins": [{"id": "a"}], "next_before": 5})
        if r.url.path.endswith("/lists") and r.method == "POST":
            return httpx.Response(201, json={"list": {"id": "ia_l_1"}})
        if r.url.path.endswith("/stats"):
            tries["stats"] += 1
            return httpx.Response(429, json={"title": "Slow down"}, headers={"retry-after": "0"}) if tries["stats"] == 1 else httpx.Response(200, json={"stats": {"countries": 3}})
        return httpx.Response(404, json={"title": "Not found", "detail": "No such place.", "request_id": "req_1"})

    c = Client("ia_key_test", base_url="https://api.test/v1")
    c._http = httpx.Client(base_url="https://api.test/v1", transport=httpx.MockTransport(handler), headers=c._http.headers)
    return c, seen


def test_pages_keys_retries_and_errors() -> None:
    ia, seen = make()
    assert [k["id"] for k in ia.list_checkins_all()] == ["a", "b"]
    ia.create_list(name="To try")
    assert any(r.method == "POST" and r.headers.get("idempotency-key") for r in seen)
    assert seen[0].headers["authorization"] == "Bearer ia_key_test"
    assert ia.get_stats()["stats"]["countries"] == 3
    with pytest.raises(ApiError) as e:
        ia.get_place("nope")
    assert e.value.status == 404 and e.value.request_id == "req_1"
