# Internet Adventurer API for Python

The client for the [Internet Adventurer API](https://internetadventurer.com/platform/documentation): every operation as a method, with your
token sent for you, retries for 429s and 5xx (honouring `Retry-After`), an `Idempotency-Key` on every POST so a
retried write acts once, problem details raised as errors with the request id, pages followed by the `…All` methods,
and exports streamed. Version 2.0.0, generated from the OpenAPI document; don't edit the client by hand.

## Install

```sh
pip install internetadventurer   # or: uv add internetadventurer
```

## Use

```python
import os
from internetadventurer import ApiError, Client

with Client(os.environ["IA_TOKEN"]) as ia:
    for k in ia.list_checkins_all(q="coffee", from_="2026-01-01"):
        print(k["at_iso"], k["place"]["name"])
    try:
        ia.propose_place_change(place_id, changes={"name": "Café Central"}, note="Renamed in May.")
    except ApiError as e:
        print(e.status, e.detail, e.request_id)
```

Python 3.11+, on httpx. Parameters that are Python keywords take a trailing underscore (`from_`, `with_`).

Get a key at https://internetadventurer.com/platform/dashboard (your own data), or connect other members with OAuth 2.1
(https://internetadventurer.com/platform/documentation#oauth). Every operation and its parameters: https://internetadventurer.com/platform/documentation/reference.

## Develop

```sh
uv run --with httpx --with pytest pytest   # or: pip install -e . pytest && pytest
```

Built by `mise run sdk` in the internetadventurer/internetadventurer repository (`scripts/sdks.ts`); how the libraries are made,
tested, versioned and released: `docs/sdks.md`. Changes: [CHANGELOG](../CHANGELOG.md).
