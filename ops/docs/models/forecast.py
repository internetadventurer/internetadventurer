# @purpose Yearly cost forecast for Internet Adventurer at 100, 1,000 and 10,000 members, by provider.
# @why  Prices and usage assumptions change; a script re-runs the whole table in a second instead of a spreadsheet drifting (python3 ops/docs/models/forecast.py).
"""
Yearly cost forecast for Internet Adventurer (run: uv run docs/forecast.py > docs/forecast.md).

A model, not a bill: list prices (checked Nov 2026) times per-user usage measured from the app's own meter, with
round, deliberately cautious assumptions. Change the numbers in USAGE / PRICES and re-run.
"""

PRICES = {
    # Vercel Pro: $20/seat includes $20 usage credit; metered beyond it
    "vercel_seat": 20.0, "vercel_credit": 20.0, "cpu_hour": 0.128, "gb_hour": 0.0106, "invocations_m": 0.60,
    "edge_m": 2.00, "edge_incl_m": 10, "transfer_gb": 0.15, "transfer_incl_gb": 1000,
    # Neon (no monthly minimum): compute per CU-hour, storage per GB-month
    "neon_launch_cu": 0.106, "neon_scale_cu": 0.222, "neon_gb": 0.35,
    # Cloudflare R2: storage per GB-month (10 GB free); ops mostly in the free tier (CDN-cached tiles)
    "r2_gb": 0.015, "r2_free_gb": 10, "r2_classb_m": 0.36,
    # Resend: free 3,000/month, Pro $20 for 50k, then $0.90 per 1,000
    "resend_pro": 20.0, "resend_overage_k": 0.90,
}
USAGE = {  # per monthly active member
    "invocations": 400, "edge": 1500, "cpu_s": 10, "gb_s": 48, "transfer_mb": 15,
    "db_mb": 15, "emails": 1.0, "first_sync_invocations": 2500, "first_sync_cpu_s": 90,
}
BACKUP_COPIES = 3 + 4 + 6 + 5      # daily, weekly, monthly, ~5 yearly kept on average
BACKUP_RATIO = 0.2                 # gzip'd JSONL vs live database size
FIXED_R2_GB = 20 + 1               # media library (admins' photos, stickers) + master roll-ups
PLANET_GB = 120                    # Protomaps planet, if chosen

def month(mau: int, signups: int = 0, plan: str = "pro_launch", tiles: str = "openfreemap") -> dict:
    u = USAGE
    inv = mau * u["invocations"] + signups * u["first_sync_invocations"]
    cpu_h = (mau * u["cpu_s"] + signups * u["first_sync_cpu_s"]) / 3600
    gb_h = mau * u["gb_s"] / 3600 + signups * u["first_sync_cpu_s"] * 1.5 / 3600
    edge_m = mau * u["edge"] / 1e6
    xfer = mau * u["transfer_mb"] / 1024
    db_gb = max(0.5, (mau + signups) * u["db_mb"] / 1024)
    emails = (mau + signups) * u["emails"]
    p = PRICES
    if plan == "hobby":
        vercel = 0.0   # free, but hard limits: 1M invocations, 4 CPU-h, 100 GB transfer, non-commercial only
    else:
        metered = cpu_h * p["cpu_hour"] + gb_h * p["gb_hour"] + inv / 1e6 * p["invocations_m"] \
            + max(0, edge_m - p["edge_incl_m"]) * p["edge_m"] + max(0, xfer - p["transfer_incl_gb"]) * p["transfer_gb"]
        vercel = p["vercel_seat"] + max(0, metered - p["vercel_credit"])
    cu_rate = p["neon_scale_cu"] if plan == "pro_scale" else p["neon_launch_cu"]
    avg_cu = 0.25 + mau / 20000 + signups / 40000                       # scale-to-zero floor + load
    hours = 730 if plan == "pro_scale" else 730 * min(1, 0.35 + mau / 50000)   # Launch idles to zero at night
    neon = avg_cu * hours * cu_rate + db_gb * p["neon_gb"]
    r2_gb = FIXED_R2_GB + db_gb * BACKUP_RATIO * BACKUP_COPIES + (PLANET_GB if tiles == "protomaps" else 0)
    r2 = max(0, r2_gb - p["r2_free_gb"]) * p["r2_gb"] + max(0, mau * 200 / 1e6 - 10) * p["r2_classb_m"]
    resend = 0 if emails <= 3000 else p["resend_pro"] + max(0, emails - 50000) / 1000 * p["resend_overage_k"]
    mapbox = 0.0
    if tiles == "mapbox":
        tiles_n = mau * 20 * 15                                            # 20 map views × ~15 vector tiles
        mapbox = max(0, tiles_n - 200_000) / 1000 * 0.25                   # Vector Tiles API, past 200k free
    hobby_ok = inv <= 1e6 and cpu_h <= 4 and xfer <= 100
    return {"vercel": vercel, "neon": neon, "r2": r2, "email": resend, "maps": mapbox,
            "total": vercel + neon + r2 + resend + mapbox, "hobby_ok": hobby_ok, "db_gb": db_gb, "r2_gb": r2_gb, "cpu_h": cpu_h, "inv": inv}

def year(mau: int, spike: int = 0, plan: str = "pro_launch", tiles: str = "openfreemap") -> dict:
    """12 months at `mau`, with one launch month that brings `spike` sign-ups (who then stay at 25%)."""
    months = [month(mau, 0, plan, tiles)] * 11 + [month(mau + spike // 4, spike, plan, tiles)]
    out = {k: sum(m[k] for m in months) for k in ("vercel", "neon", "r2", "email", "maps", "total")}
    out["hobby_ok"] = all(m["hobby_ok"] for m in months)
    return out

def money(x: float) -> str:
    return f"${x:,.0f}" if x >= 100 else f"${x:,.2f}"

if __name__ == "__main__":
    print("| Members (monthly active) | Launch spike | Hobby (today) | Pro + Neon Launch | Pro + Neon Scale | Per member / year | Break-even fee if 5% pay |")
    print("|---|---|---|---|---|---|---|")
    for mau in (100, 1_000, 10_000, 100_000, 1_000_000):
        for spike in ((0, 10_000, 100_000) if mau <= 10_000 else (0, 100_000)):
            h = year(mau, spike, "hobby")
            a = year(mau, spike, "pro_launch")
            s = year(mau, spike, "pro_scale")
            members = mau + spike // 4
            print(f"| {mau:,} | {f'+{spike:,}' if spike else 'none'} | {'$0 (fits)' if h['hobby_ok'] else 'over limits'} | {money(a['total'])} | {money(s['total'])} "
                  f"| {money(a['total'] / members)} | {money(a['total'] / max(1, members * 0.05))} |")
    print()
    print("Breakdown for 10,000 members with a 100,000 sign-up spike (Pro + Neon Launch, a year):")
    b = year(10_000, 100_000, "pro_launch")
    print(", ".join(f"{k} {money(v)}" for k, v in b.items() if k not in ("hobby_ok", "total")) + f"; total {money(b['total'])}")
    print()
    print("Map tiles for a year at 10,000 / 100,000 / 1,000,000 members:")
    for tiles in ("openfreemap", "protomaps", "mapbox"):
        print(f"- {tiles}: " + " / ".join(money(year(m, 0, 'pro_launch', tiles)['maps'] + (12 * max(0, PLANET_GB) * PRICES['r2_gb'] if tiles == 'protomaps' else 0)) for m in (10_000, 100_000, 1_000_000)))
