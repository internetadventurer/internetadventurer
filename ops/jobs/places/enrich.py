# @purpose Monthly open-places enrichment for Internet Adventurer: Foursquare Open Source Places, Overture Maps and OpenStreetMap Nominatim facts for every venue the app knows.
# @why  The heavy lifting (DuckDB over public Parquet, a five-hour Nominatim crawl at one request a second) belongs in a scheduled job, not in the app's 60-second
#       functions. It talks to the app only through two cron-secret endpoints: the venue list out, the facts back in. Run monthly in Vercel Sandbox (ops/jobs/sandbox-run.sh).
# /// script
# requires-python = ">=3.15"
# dependencies = ["duckdb>=2.0", "httpx>=0.28.1"]
# ///
"""
Enrich our venues with open places data, and post the facts back to the app.

    uv run ops/jobs/places/enrich.py                       # everything: Foursquare OS Places, Overture, Nominatim
    uv run ops/jobs/places/enrich.py --only overture --limit 500
    uv run ops/jobs/places/enrich.py --only nominatim --minutes 30
    uv run ops/jobs/places/enrich.py --only mapbox --max-usd 5   # opt-in, paid: venues still missing a neighborhood

Like a researcher with three reference books:
  * Foursquare Open Source Places: same ids as our venues, so an exact lookup (locality, categories, website, closed).
  * Overture Maps places: matched by distance (< 150 m) and name similarity; adds aliases, categories and landmark kind.
  * OSM Nominatim: reverse geocode of every venue at 1 request/second (its usage policy) for neighborhood + locality.
  * Mapbox (opt-in, never in the default run): Permanent Geocoding, the only Mapbox tier whose results may be stored,
    at $5 per 1,000 with no free tier, for venues the free sources left without a neighborhood. Needs
    MAPBOX_SECRET_TOKEN; --max-usd caps the spend (default $5, about 1,000 venues).

DuckDB reads only the Parquet row groups whose bounding boxes touch our venues, so a run moves megabytes, not the
whole 60M-place release. Needs SITE_URL and CRON_SECRET (the app's cron secret), plus HF_TOKEN for the Foursquare
dataset on Hugging Face (free; accept the dataset terms once). No database credentials.
"""
from __future__ import annotations

import argparse
import os
import re
import sys
import time
from collections import defaultdict

import duckdb
import httpx

SITE = os.environ.get("SITE_URL", "https://internetadventurer.com").rstrip("/")
SECRET = os.environ.get("CRON_SECRET", "")
UA = "internetadventurer/1.0 (+https://internetadventurer.com/built-with; privacy@internetadventurer.com)"
OVERTURE = os.environ.get("OVERTURE_PLACES")       # override, e.g. s3://overturemaps-us-west-2/release/2026-10-22.0/theme=places/type=place/*
FSQ = os.environ.get("FSQ_PLACES", "hf://datasets/foursquare/fsq-os-places/release/dt=*/places/parquet/*.parquet")
LANDMARK = re.compile(r"landmark|monument|museum|castle|historic|memorial|palace|cathedral|basilica|temple|shrine|"
                      r"national_park|attraction|ruin|archaeolog|fort|tower|statue|unesco|gallery|opera|lighthouse", re.I)


def api(method: str, path: str, **kw):
    r = httpx.request(method, f"{SITE}{path}", headers={"authorization": f"Bearer {SECRET}", "user-agent": UA}, timeout=120, **kw)
    r.raise_for_status()
    return r.json()


DRY = False


def post(facts: list[dict]):
    if DRY:
        return 0
    saved = 0
    for i in range(0, len(facts), 500):
        saved += api("POST", "/api/v1/system/places/facts", json={"facts": facts[i:i + 500]})["saved"]
    return saved


def label(cat: str | None) -> str | None:
    return cat.replace("_", " ").capitalize() if cat and LANDMARK.search(cat) else None


def connect() -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    for ext in ("httpfs", "spatial"):
        con.install_extension(ext)
        con.load_extension(ext)
    con.execute("SET s3_region='us-west-2'")
    if os.environ.get("HF_TOKEN"):
        con.execute("CREATE SECRET hf (TYPE huggingface, TOKEN ?)", [os.environ["HF_TOKEN"]])
    return con


def overture_path(con) -> str:
    if OVERTURE:
        return OVERTURE
    # the newest release folder on the public bucket
    rel = con.execute("SELECT max(regexp_extract(file, 'release/([^/]+)/', 1)) FROM glob('s3://overturemaps-us-west-2/release/*/theme=places/type=place/*')").fetchone()[0]
    return f"s3://overturemaps-us-west-2/release/{rel}/theme=places/type=place/*"


def fsq_os(con, venues: list[dict]) -> list[dict]:
    con.execute("CREATE OR REPLACE TEMP TABLE want AS SELECT unnest(?::VARCHAR[]) id", [[v["id"] for v in venues]])
    rows = con.execute(f"""
        SELECT p.fsq_place_id, p.locality, p.region, p.country, p.fsq_category_labels, p.website, p.date_closed
        FROM read_parquet('{FSQ}', hive_partitioning = true) p JOIN want w ON w.id = p.fsq_place_id
        QUALIFY row_number() OVER (PARTITION BY p.fsq_place_id ORDER BY p.dt DESC) = 1""").fetchall()
    out = []
    for vid, loc, reg, cc, cats, web, closed in rows:
        leaf = [c.split(">")[-1].strip() for c in (cats or [])]
        out.append({"venue_id": vid, "source": "fsq_os", "locality": loc, "region": reg, "country": cc, "categories": leaf,
                    "website": web, "closed": str(closed) if closed else None,
                    "landmark": next((c for c in leaf if LANDMARK.search(c.replace(" ", "_"))), None)})
    return out


def overture(con, venues: list[dict]) -> list[dict]:
    path = overture_path(con)
    cells: dict[tuple[int, int], list[dict]] = defaultdict(list)
    for v in venues:
        cells[(int(v["lat"] // 0.5), int(v["lng"] // 0.5))].append(v)
    out = []
    for n, ((cy, cx), vs) in enumerate(cells.items(), 1):
        con.execute("CREATE OR REPLACE TEMP TABLE v AS SELECT * FROM (SELECT unnest(?::VARCHAR[]) id, unnest(?::VARCHAR[]) name, "
                    "unnest(?::DOUBLE[]) lat, unnest(?::DOUBLE[]) lng)",
                    [[x["id"] for x in vs], [x["name"] or "" for x in vs], [x["lat"] for x in vs], [x["lng"] for x in vs]])
        ymin, xmin = cy * 0.5 - 0.01, cx * 0.5 - 0.01
        rows = con.execute(f"""
            WITH p AS (
              SELECT names.primary AS name, map_values(names.common) AS common, categories.primary AS cat,
                     categories.alternate AS alt, websites[1] AS web, ST_Y(geometry) AS lat, ST_X(geometry) AS lng
              FROM read_parquet('{path}', hive_partitioning = true)
              WHERE bbox.xmin BETWEEN {xmin} AND {xmin + 0.52} AND bbox.ymin BETWEEN {ymin} AND {ymin + 0.52})
            SELECT v.id, p.name, p.common, p.cat, p.alt, p.web
            FROM v JOIN p ON abs(p.lat - v.lat) < 0.0015 AND abs(p.lng - v.lng) < 0.0015 / cos(radians(v.lat))
            WHERE jaro_winkler_similarity(lower(p.name), lower(v.name)) > 0.82
            QUALIFY row_number() OVER (PARTITION BY v.id ORDER BY jaro_winkler_similarity(lower(p.name), lower(v.name)) DESC) = 1
        """).fetchall()
        for vid, name, common, cat, alt, web in rows:
            out.append({"venue_id": vid, "source": "overture", "aliases": [name, *(common or [])],
                        "categories": [c.replace("_", " ") for c in [cat, *(alt or [])] if c], "website": web,
                        "landmark": label(cat) or next((label(a) for a in (alt or []) if label(a)), None)})
        print(f"  overture cell {n}/{len(cells)}: {len(rows)}/{len(vs)} matched", file=sys.stderr)
    return out


def nominatim(venues: list[dict], minutes: float) -> list[dict]:
    """Every venue, politely: one request per second, identified, results cached by the app so each venue is asked once."""
    out, stop, email = [], time.time() + minutes * 60, os.environ.get("NOMINATIM_EMAIL")
    with httpx.Client(headers={"user-agent": UA}, timeout=30) as http:
        for i, v in enumerate(venues):
            if time.time() > stop:
                print(f"  nominatim: time's up after {i} venues; the rest next run", file=sys.stderr)
                break
            t0 = time.time()
            try:
                r = http.get("https://nominatim.openstreetmap.org/reverse", params={"format": "jsonv2", "lat": v["lat"], "lon": v["lng"],
                             "zoom": 18, "addressdetails": 1, "accept-language": "en", **({"email": email} if email else {})})
                if r.status_code == 429 or r.status_code >= 500:
                    time.sleep(30)
                    continue
                j, a = r.json(), r.json().get("address", {})
                kind = f"{j.get('category')}_{j.get('type')}" if j.get("category") in ("tourism", "historic") else None
                out.append({"venue_id": v["id"], "source": "nominatim",
                            "neighborhood": a.get("neighbourhood") or a.get("quarter") or a.get("suburb") or a.get("city_district"),
                            "locality": a.get("city") or a.get("town") or a.get("village") or a.get("municipality"),
                            "region": a.get("state") or a.get("province"), "country": a.get("country"), "landmark": label(kind)})
            except (httpx.HTTPError, ValueError) as e:
                print(f"  nominatim {v['id']}: {e}", file=sys.stderr)
            if len(out) and len(out) % 200 == 0:
                post(out[-200:])                     # save as we go: a cancelled run keeps its progress
            time.sleep(max(0, 1.05 - (time.time() - t0)))
    return out[len(out) - len(out) % 200:] if len(out) % 200 else []


def mapbox(venues: list[dict], max_usd: float) -> list[dict]:
    token = os.environ.get("MAPBOX_SECRET_TOKEN")
    if not token:
        print("  mapbox: skipped (set MAPBOX_SECRET_TOKEN)", file=sys.stderr)
        return []
    cap = int(max_usd / 0.005)                    # Permanent Geocoding: $5 per 1,000 requests
    out = []
    with httpx.Client(headers={"user-agent": UA}, timeout=30) as http:
        for v in venues[:cap]:
            try:
                r = http.get("https://api.mapbox.com/search/geocode/v6/reverse", params={"longitude": v["lng"], "latitude": v["lat"],
                             "types": "neighborhood,locality,place,region,country", "permanent": "true", "language": "en", "access_token": token})
                if r.status_code == 429:
                    time.sleep(60)
                    continue
                r.raise_for_status()
                by = {}
                for f in r.json().get("features", []):
                    by.setdefault(f["properties"].get("feature_type"), f["properties"].get("name"))
                out.append({"venue_id": v["id"], "source": "mapbox", "neighborhood": by.get("neighborhood") or by.get("locality"),
                            "locality": by.get("place"), "region": by.get("region"), "country": by.get("country")})
            except (httpx.HTTPError, ValueError, KeyError) as e:
                print(f"  mapbox {v['id']}: {e}", file=sys.stderr)
    print(f"  mapbox: {len(out)} venues, about ${len(out) * 0.005:.2f}", file=sys.stderr)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", choices=["fsq", "overture", "nominatim", "mapbox"], action="append")
    ap.add_argument("--max-usd", type=float, default=5, help="spend cap for the opt-in Mapbox source ($5 per 1,000 venues)")
    ap.add_argument("--limit", type=int, default=20000)
    ap.add_argument("--minutes", type=float, default=300, help="time budget for Nominatim (1 venue a second)")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    global DRY
    DRY = a.dry_run
    if not SECRET:
        sys.exit("Set CRON_SECRET (and SITE_URL if not production).")
    want = set(a.only or ["fsq", "overture", "nominatim"])
    con = connect() if want & {"fsq", "overture"} else None
    if want & {"fsq", "overture"}:
        p = api("GET", f"/api/v1/system/places/pending?source=open&limit={a.limit}")
        print(f"open data: {len(p['venues'])} of {p['total']} venues to look up", file=sys.stderr)
        for name, fn in (("fsq", fsq_os), ("overture", overture)):
            if name in want and p["venues"]:
                try:
                    facts = fn(con, p["venues"])
                    print(f"{name}: {len(facts)} facts" + ("" if a.dry_run else f", saved {post(facts)}"), file=sys.stderr)
                except duckdb.Error as e:                # one source being down never stops the others
                    print(f"{name}: skipped ({e})", file=sys.stderr)
    if "nominatim" in want:
        p = api("GET", f"/api/v1/system/places/pending?source=nominatim&limit={a.limit}")
        print(f"nominatim: {len(p['venues'])} of {p['total']} venues to look up", file=sys.stderr)
        rest = nominatim(p["venues"], a.minutes)
        if rest and not a.dry_run:
            post(rest)
    if "mapbox" in want:                          # only when asked for by name: it costs money
        p = api("GET", f"/api/v1/system/places/pending?source=mapbox&limit={a.limit}")
        print(f"mapbox: {len(p['venues'])} venues still missing a neighborhood", file=sys.stderr)
        facts = [] if a.dry_run else mapbox(p["venues"], a.max_usd)
        if facts:
            print(f"mapbox: saved {post(facts)}", file=sys.stderr)


if __name__ == "__main__":
    main()
