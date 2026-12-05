# @purpose Copy the newest Foursquare Open Source Places release (every place in the world, the category tree, and what changed) into the primary bucket as Parquet laid out for lookups by id and by area.
# @why  The app answers place questions straight from R2 with ranged reads, so 100M rows never touch Postgres; reshaping 10 GB of Parquet needs DuckDB and real disk, which a scheduled job has and a 60-second function does not.
#       Run monthly in Vercel Sandbox (or Admin › Data › Import now); writes only under places/fsq-os/ in the bucket.
# /// script
# requires-python = ">=3.15"
# dependencies = ["duckdb>=1.4"]
# ///
"""
Import Foursquare Open Source Places (the whole world) into the primary bucket.

    uv run ops/jobs/places/fsq_os_to_r2.py                               # newest release on Hugging Face -> R2
    uv run ops/jobs/places/fsq_os_to_r2.py --out /tmp/fsq --no-upload    # build locally, upload nothing
    uv run ops/jobs/places/fsq_os_to_r2.py --source ./release --release 2026-11-11 --out /tmp/fsq --no-upload   # from a local copy

Like a library re-shelving a delivery twice: once by call number (by-id, sorted by fsq_place_id, 256 shelves by the first
two hex characters) and once by where the books are about (by-country, each country in thin latitude strips run west to
east, so a neighbourhood sits in a few row groups). Small row groups keep a single lookup to a footer plus one group.

Writes, under places/fsq-os/<release>/ in the bucket:
    by-id/prefix=<xx>/*.parquet        every place column, sorted by fsq_place_id
    by-country/country=<CC>/*.parquet  every place column, in 0.01-degree latitude strips, west to east
    categories.parquet                 the six-level category tree
    deltas.parquet                     add / update / remove / merge since the previous release (ours: a diff of the two
                                       releases; plus Foursquare's own delta files, with merge redirects, when FSQ_DELTAS
                                       points at them, e.g. a Places Portal download)
    redirects.parquet                  merged id -> surviving id, carried forward from earlier releases
    manifest.json                      release, counts, file list, columns
then points places/fsq-os/latest.json at it (last, so a failed run never leaves a half release live) and deletes all
but the previous release.

Needs HF_TOKEN (free; accept the dataset terms on Hugging Face once), and for the upload R2_ACCOUNT_ID (or S3_ENDPOINT),
S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and PLACES_BUCKET (the primary bucket). Disk: about 3x the release (30 GB);
WORK_DIR picks where (the runner's /mnt).
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import duckdb

HF = "hf://datasets/foursquare/fsq-os-places/release"
ROOT = "places/fsq-os"
ID_GROUP_ROWS = 4_096          # one lookup reads ~1 MB
AREA_GROUP_ROWS = 8_192


def sh(*args: str, **kw) -> str:
    return subprocess.run(args, check=True, text=True, capture_output=True, **kw).stdout


def connect(work: Path, remote: bool) -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    if remote:   # hf:// needs httpfs; a local --source needs no extension at all
        con.install_extension("httpfs")
        con.load_extension("httpfs")
    (work / "tmp").mkdir(parents=True, exist_ok=True)
    con.execute(f"SET temp_directory = '{work / 'tmp'}'")
    con.execute("SET preserve_insertion_order = false")   # the splits stream; each shelf's sort gives the order
    if os.environ.get("DUCKDB_MEMORY"):
        con.execute(f"SET memory_limit = '{os.environ['DUCKDB_MEMORY']}'")
    if os.environ.get("HF_TOKEN"):
        con.execute("CREATE SECRET hf (TYPE huggingface, TOKEN ?)", [os.environ["HF_TOKEN"]])
    return con


def sort_shelves(con, root: Path, order: str, group_rows: int):
    """Sort each partition folder's rows on their own and write them back as one file (data_0.parquet), in row groups
    of group_rows. One shelf at a time fits in memory, where the whole release would spill tens of GB to disk."""
    for shelf in sorted(p for p in root.iterdir() if p.is_dir()):
        files = sorted(shelf.glob("*.parquet"))
        tmp = shelf / "sorted.tmp"
        con.execute(f"""COPY (SELECT * FROM read_parquet({[str(f) for f in files]}, hive_partitioning = false) ORDER BY {order})
                        TO '{tmp}' (FORMAT parquet, COMPRESSION snappy, ROW_GROUP_SIZE {group_rows})""")
        for f in files:
            f.unlink()
        tmp.rename(shelf / "data_0.parquet")


def newest_release(con) -> str:
    return con.execute(f"SELECT max(regexp_extract(file, 'dt=([0-9-]+)', 1)) FROM glob('{HF}/dt=*/places/parquet/*.parquet')").fetchone()[0]


class Bucket:
    """The primary bucket through the aws CLI (as ops/jobs/protomaps-to-r2.sh), or nothing with --no-upload."""

    def __init__(self, enabled: bool):
        self.enabled = enabled
        if not enabled:
            return
        self.endpoint = os.environ.get("S3_ENDPOINT") or f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com"
        self.bucket = os.environ.get("PLACES_BUCKET", "internetadventurer")
        self.env = {**os.environ, "AWS_ACCESS_KEY_ID": os.environ["S3_ACCESS_KEY_ID"], "AWS_SECRET_ACCESS_KEY": os.environ["S3_SECRET_ACCESS_KEY"],
                    "AWS_DEFAULT_REGION": os.environ.get("AWS_DEFAULT_REGION", "auto")}

    def aws(self, *args: str) -> str:
        return sh("aws", *args, "--endpoint-url", self.endpoint, env=self.env)

    def get(self, key: str) -> bytes | None:
        if not self.enabled:
            return None
        r = subprocess.run(["aws", "s3", "cp", f"s3://{self.bucket}/{key}", "-", "--endpoint-url", self.endpoint], env=self.env, capture_output=True)
        return r.stdout if r.returncode == 0 else None

    def download(self, key: str, to: Path) -> bool:
        data = self.get(key)
        if data is None:
            return False
        to.parent.mkdir(parents=True, exist_ok=True)
        to.write_bytes(data)
        return True

    def sync(self, src: Path, prefix: str):
        if self.enabled:
            self.aws("s3", "sync", str(src), f"s3://{self.bucket}/{prefix}", "--only-show-errors", "--no-progress")

    def put_json(self, key: str, value: dict):
        if self.enabled:
            subprocess.run(["aws", "s3", "cp", "-", f"s3://{self.bucket}/{key}", "--endpoint-url", self.endpoint, "--content-type", "application/json"],
                           input=json.dumps(value, indent=1).encode(), env=self.env, check=True)

    def releases(self) -> list[str]:
        if not self.enabled:
            return []
        out = subprocess.run(["aws", "s3", "ls", f"s3://{self.bucket}/{ROOT}/", "--endpoint-url", self.endpoint], env=self.env, capture_output=True, text=True).stdout
        return sorted(line.split()[-1].rstrip("/") for line in out.splitlines() if line.strip().startswith("PRE ") and line.split()[-1][:4].isdigit())

    def remove(self, release: str):
        if self.enabled:
            self.aws("s3", "rm", f"s3://{self.bucket}/{ROOT}/{release}/", "--recursive", "--only-show-errors")


def files_by_partition(out: Path, layout: str, key: str) -> dict[str, list[str]]:
    parts: dict[str, list[str]] = {}
    for f in sorted((out / layout).glob(f"{key}=*/*.parquet")):
        parts.setdefault(f.parent.name.split("=", 1)[1], []).append(f.relative_to(out).as_posix())
    return parts


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--release", help="dt of the release (default: the newest on Hugging Face, or required with --source)")
    ap.add_argument("--source", help="a local folder with places/ and categories/ Parquet (instead of Hugging Face)")
    ap.add_argument("--previous", help="a local by-id folder of the previous release to diff against (default: the bucket's latest)")
    ap.add_argument("--out", default=None, help="where to build (default: $WORK_DIR/fsq-os)")
    ap.add_argument("--no-upload", action="store_true", help="build locally only")
    ap.add_argument("--force", action="store_true", help="import even when this release is already the latest")
    a = ap.parse_args()

    work = Path(os.environ.get("WORK_DIR", "/tmp"))
    con = connect(work, remote=not a.source)
    bucket = Bucket(not a.no_upload)
    release = a.release or (None if a.source else newest_release(con))
    if not release:
        print("No release given or found.", file=sys.stderr)
        return 2
    live = json.loads(bucket.get(f"{ROOT}/latest.json") or b"{}").get("release")
    if live == release and not a.force:
        print(f"Release {release} is already imported. Nothing to do (--force to redo).")
        return 0
    src = Path(a.source) if a.source else None
    places_src = f"{src}/places/**/*.parquet" if src else f"{HF}/dt={release}/places/parquet/*.parquet"
    cats_src = f"{src}/categories/**/*.parquet" if src else f"{HF}/dt={release}/categories/parquet/*.parquet"
    out = Path(a.out or work / "fsq-os") / release
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    t0 = time.time()

    # 1. one local copy of the release (every later step reads it several times; Hugging Face only once)
    raw = work / "fsq-os-raw.parquet"
    print(f"Copying release {release} ...", flush=True)
    con.execute(f"COPY (SELECT * FROM read_parquet('{places_src}', union_by_name = true)) TO '{raw}' (FORMAT parquet, COMPRESSION zstd)")
    con.execute(f"CREATE VIEW places AS SELECT * FROM read_parquet('{raw}')")
    columns = [r[0] for r in con.execute("DESCRIBE places").fetchall()]
    total = con.execute("SELECT count(*) FROM places").fetchone()[0]
    print(f"  {total:,} places, {len(columns)} columns ({time.time() - t0:.0f} s)", flush=True)

    # 2. by id: 256 shelves, sorted, small row groups (snappy: hyparquet reads it without extra code). The world (110
    #    million places) can't be sorted in one go on a 64 GB disk, so it's split into its shelves unsorted (streamed, no
    #    spill), and each shelf is sorted on its own
    con.execute(f"""COPY (SELECT *, substr(fsq_place_id, 1, 2) AS prefix FROM places)
                    TO '{out / "by-id"}' (FORMAT parquet, COMPRESSION snappy, PARTITION_BY (prefix), OVERWRITE_OR_IGNORE)""")
    sort_shelves(con, out / "by-id", "fsq_place_id", ID_GROUP_ROWS)
    print(f"  by id ({time.time() - t0:.0f} s)", flush=True)
    # from here the sorted shelves stand in for the download, which frees its disk for the next layout
    con.execute(f"CREATE OR REPLACE VIEW places AS SELECT * FROM read_parquet('{out / 'by-id'}/**/*.parquet', hive_partitioning = false)")
    raw.unlink(missing_ok=True)

    # 3. by area: per country, in east-west runs along 0.01-degree (about 1.1 km) latitude strips, so every row group spans
    #    a sliver of latitude and a stretch of longitude, and a 250 m search touches one or two strips
    con.execute(f"""COPY (SELECT *, coalesce(nullif(upper(country), ''), 'XX') AS country_part FROM places)
                    TO '{out / "by-country-tmp"}' (FORMAT parquet, COMPRESSION snappy, PARTITION_BY (country_part), OVERWRITE_OR_IGNORE)""")
    sort_shelves(con, out / "by-country-tmp", "floor(coalesce(latitude, 0) * 100), longitude", AREA_GROUP_ROWS)
    (out / "by-country").mkdir()
    for d in (out / "by-country-tmp").iterdir():
        d.rename(out / "by-country" / d.name.replace("country_part=", "country="))
    (out / "by-country-tmp").rmdir()
    countries = dict(con.execute("SELECT coalesce(nullif(upper(country), ''), 'XX'), count(*) FROM places GROUP BY 1 ORDER BY 1").fetchall())
    print(f"  by country: {len(countries)} ({time.time() - t0:.0f} s)", flush=True)

    # 4. the category tree
    con.execute(f"COPY (SELECT * FROM read_parquet('{cats_src}', union_by_name = true) ORDER BY category_id) TO '{out / 'categories.parquet'}' (FORMAT parquet, COMPRESSION snappy)")
    n_cats = con.execute(f"SELECT count(*) FROM '{out / 'categories.parquet'}'").fetchone()[0]

    # 5. what changed: our own diff with the previous release, plus Foursquare's delta files when we have them
    prev_dir = Path(a.previous) if a.previous else None
    prev_release = live if live and live != release else None
    if not prev_dir and prev_release:
        prev_dir = work / "fsq-os-prev"
        shutil.rmtree(prev_dir, ignore_errors=True)
        manifest_prev = json.loads(bucket.get(f"{ROOT}/{prev_release}/manifest.json") or b"{}")
        for files in manifest_prev.get("files", {}).get("by_id", {}).values():
            for f in files:
                bucket.download(f"{ROOT}/{prev_release}/{f}", prev_dir / f)
        bucket.download(f"{ROOT}/{prev_release}/redirects.parquet", prev_dir / "redirects.parquet")
        prev_dir = prev_dir / "by-id"
    have_prev = bool(prev_dir and any(prev_dir.rglob("*.parquet")))
    if have_prev:
        con.execute(f"CREATE VIEW prev AS SELECT fsq_place_id, date_refreshed, date_closed FROM read_parquet('{prev_dir}/**/*.parquet')")
        con.execute("""CREATE TABLE diff AS
            SELECT n.fsq_place_id, 'add' AS action, NULL::VARCHAR AS redirect FROM places n ANTI JOIN prev p USING (fsq_place_id)
            UNION ALL SELECT p.fsq_place_id, 'remove', NULL FROM prev p ANTI JOIN places n USING (fsq_place_id)
            UNION ALL SELECT n.fsq_place_id, 'update', NULL FROM places n JOIN prev p USING (fsq_place_id)
              WHERE n.date_refreshed IS DISTINCT FROM p.date_refreshed OR n.date_closed IS DISTINCT FROM p.date_closed""")
    else:
        con.execute("CREATE TABLE diff (fsq_place_id VARCHAR, action VARCHAR, redirect VARCHAR)")
    source = "diff with the previous release" if have_prev else "first import (no previous release)"
    if os.environ.get("FSQ_DELTAS"):
        # Foursquare's own deltas: authoritative, and the only source of merges (which id a removed one became)
        con.execute(f"""CREATE TABLE theirs AS SELECT fsq_place_id, lower(action) AS action, redirect
                        FROM read_parquet('{os.environ['FSQ_DELTAS']}', union_by_name = true)""")
        con.execute("DELETE FROM diff WHERE fsq_place_id IN (SELECT fsq_place_id FROM theirs)")
        con.execute("INSERT INTO diff SELECT * FROM theirs")
        source = "Foursquare delta files" + (" + diff" if have_prev else "")
    con.execute(f"COPY (SELECT * FROM diff ORDER BY fsq_place_id) TO '{out / 'deltas.parquet'}' (FORMAT parquet, COMPRESSION snappy)")
    deltas = dict(con.execute("SELECT action, count(*) FROM diff GROUP BY 1").fetchall())

    # merge redirects, carried forward: an id merged two releases ago still finds its place
    old_redirects = (work / "fsq-os-prev" / "redirects.parquet") if prev_release and not a.previous else (Path(a.previous).parent / "redirects.parquet" if a.previous else None)
    carried = f"UNION ALL SELECT fsq_place_id, redirect FROM '{old_redirects}'" if old_redirects and old_redirects.exists() else ""
    con.execute(f"""COPY (SELECT fsq_place_id, any_value(redirect) AS redirect FROM (
                          SELECT fsq_place_id, redirect FROM diff WHERE action = 'merge' AND redirect IS NOT NULL {carried})
                        WHERE fsq_place_id NOT IN (SELECT fsq_place_id FROM places) GROUP BY 1 ORDER BY 1)
                    TO '{out / 'redirects.parquet'}' (FORMAT parquet, COMPRESSION snappy, ROW_GROUP_SIZE {ID_GROUP_ROWS})""")

    manifest = {
        "release": release, "imported_at": int(time.time()), "places": total, "categories": n_cats, "countries": countries,
        "deltas": {"added": deltas.get("add", 0), "updated": deltas.get("update", 0), "removed": deltas.get("remove", 0),
                   "merged": deltas.get("merge", 0), "source": source},
        "files": {"by_id": files_by_partition(out, "by-id", "prefix"), "by_country": files_by_partition(out, "by-country", "country"),
                  "categories": "categories.parquet", "deltas": "deltas.parquet", "redirects": "redirects.parquet"},
        "columns": columns, "license": "Apache-2.0 (Foursquare Open Source Places)",
    }
    # the app reads keys relative to the bucket
    for layout in ("by_id", "by_country"):
        manifest["files"][layout] = {k: [f"{ROOT}/{release}/{f}" for f in v] for k, v in manifest["files"][layout].items()}
    for k in ("categories", "deltas", "redirects"):
        manifest["files"][k] = f"{ROOT}/{release}/{manifest['files'][k]}"
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1))
    raw.unlink(missing_ok=True)
    print(f"Built {out} in {time.time() - t0:.0f} s: {json.dumps(manifest['deltas'])}", flush=True)

    # 6. upload, then switch, then tidy (keep the previous release for a month's grace)
    bucket.sync(out, f"{ROOT}/{release}")
    bucket.put_json(f"{ROOT}/latest.json", {"release": release, "at": manifest["imported_at"]})
    for old in bucket.releases():
        if old not in (release, prev_release):
            bucket.remove(old)
    if bucket.enabled:
        print(f"Live: {ROOT}/{release} (the app picks it up within ten minutes).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
