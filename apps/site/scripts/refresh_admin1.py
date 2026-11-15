#!/usr/bin/env python3
"""Rebuild server/data/admin1.tsv.gz: admin-1 (state/province) reference points from GeoNames cities1000.

Source: GeoNames (CC BY 4.0) as packaged by `reverse_geocode` (pip). For the very latest GeoNames dump, pass
--fresh (needs network access to download.geonames.org): the package re-downloads cities1000 + admin1 codes.

    pip install --upgrade reverse_geocode scipy
    python3 scripts/refresh_admin1.py [--fresh]

Format (read by server/geo/admin1.ts):
    # comment
    #S <tab> CC|State <tab> CC|State ...   (index = position)
    CC <tab> lat(2dp) <tab> lng(2dp) <tab> state-index      (one row per distinct rounded point)
"""
import gzip
import os
import sys
from importlib.metadata import version
from pathlib import Path

import reverse_geocode

OUT = Path(__file__).resolve().parent.parent / "server" / "data" / "admin1.tsv.gz"


def main() -> None:
    pkg = Path(reverse_geocode.__file__).parent
    if "--fresh" in sys.argv and (pkg / "geocode.gz").exists():
        (pkg / "geocode.gz").unlink()   # GeocodeData re-downloads the current GeoNames dump
    data = reverse_geocode.GeocodeData(min_population=0)   # cities1000 is already >= 1,000 people
    index: dict[str, int] = {}
    rows: set[tuple[str, float, float, int]] = set()
    for loc in data._locations:
        cc, state = loc.get("country_code"), (loc.get("state") or "").strip()
        if not cc or not state:
            continue
        key = f"{cc}|{state}"
        i = index.setdefault(key, len(index))
        rows.add((cc, round(float(loc["latitude"]), 2), round(float(loc["longitude"]), 2), i))
    names = sorted(index, key=index.get)
    with gzip.open(OUT, "wt", encoding="utf-8", compresslevel=9) as f:
        f.write(f"# Admin-1 (state/province) reference points. Derived from GeoNames (geonames.org), CC BY 4.0, "
                f"via reverse_geocode {version('reverse_geocode')}.\n")
        f.write("#S\t" + "\t".join(names) + "\n")
        for cc, la, lo, i in sorted(rows):
            f.write(f"{cc}\t{la:g}\t{lo:g}\t{i}\n")
    print(f"{OUT.relative_to(Path.cwd()) if OUT.is_relative_to(Path.cwd()) else OUT}: {len(names)} divisions, {len(rows)} points")


if __name__ == "__main__":
    main()
