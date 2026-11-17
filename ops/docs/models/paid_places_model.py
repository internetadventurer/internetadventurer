# @purpose Cost model for paid Foursquare Places data: naive per-member fetching against fetch-once-and-share, for 10,000 members.
# @why  The app's paid-data policy (off by default, fetch once, monthly cap) rests on these numbers; keeping the model runnable keeps the policy honest.
"""Cost model: paying Foursquare's Places API for every place, city and site 10,000 members touch.

Run: python3 docs/paid_places_model.py   (prints the markdown table used in docs/operations.md)

Prices: Foursquare's published Places API tiers per 1,000 calls in a calendar month (foursquare.com/products/pricing).
  Pro (search, details with basic fields): first 500 free, $15 to 100k, $12 to 500k, $9 above.
  Premium (details with rating/stats/price, photos, tips): $18.75 to 100k, $15 to 500k, $11.25 above.
Volumes: one real power user today has 47,151 places and 108,539 checkins; most members have far fewer. The scenarios
below bracket a typical member (places they checked in to plus places they saved), how much members overlap (the same
cafés, airports and landmarks), and how many distinct cities they cover. Collection sites are today's real count.
"""
import math

PRO = [(500, 0.0), (100_000, 15.0), (500_000, 12.0), (math.inf, 9.0)]
PREMIUM = [(100_000, 18.75), (500_000, 15.0), (math.inf, 11.25)]
MEMBERS, SITES, CAP = 10_000, 19_186, 40.0


def cost(calls, tiers, done=0):
    usd, at, left = 0.0, done, calls
    for up_to, cpm in tiers:
        if left <= 0:
            break
        here = max(0, min(left, up_to - at))
        usd += here * cpm / 1000
        at += here
        left -= here
    return usd


def months_at_cap(calls, tiers):
    """Months to finish under the monthly dollar cap (tiers restart each month)."""
    per_month, lo, hi = 0, 0, 10**9
    while lo < hi:   # most calls whose cost fits under the cap in one month
        mid = (lo + hi + 1) // 2
        lo, hi = (mid, hi) if cost(mid, tiers) <= CAP else (lo, mid - 1)
    per_month = lo
    return math.ceil(calls / per_month) if per_month else math.inf


SCENARIOS = {   # places per member, share of places unique across members, distinct cities across all members
    "Light (500 places each)": (500, 0.60, 8_000),
    "Typical (1,500 places each)": (1_500, 0.45, 20_000),
    "Heavy (5,000 places each)": (5_000, 0.35, 40_000),
}

def usd(x):
    return f"${x:,.0f}"
rows = []
for name, (per, uniq, cities) in SCENARIOS.items():
    mentions = MEMBERS * per
    places = int(mentions * uniq)
    # naive: every member pays for their own places (Premium details) and 60 city searches every month
    naive_once = cost(mentions, PREMIUM)
    naive_month = cost(MEMBERS * 60, PRO)
    # ours, if everything were switched on: one Premium details call per unique place, one Pro search per city and per site, ever
    details = cost(places, PREMIUM)
    searches = cost(cities + SITES, PRO)
    rows.append((name, mentions, places, cities, naive_once, naive_month, details, searches,
                 months_at_cap(places, PREMIUM), months_at_cap(cities + SITES, PRO)))

print("| Scenario (10,000 members) | Place mentions | Unique places | Cities | Naive: details for each member | Naive: city searches, every month | Ours: details once per place | Ours: cities + sites once | Months at $40 cap (details · searches) |")
print("|---|---:|---:|---:|---:|---:|---:|---:|---:|")
for r in rows:
    print(f"| {r[0]} | {r[1]:,} | {r[2]:,} | {r[3]:,} | {usd(r[4])} | {usd(r[5])}/month | {usd(r[6])} once | {usd(r[7])} once | {r[8]:,} · {r[9]:,} |")
print()
print(f"Cities + sites alone (no place details): {usd(cost(20_000 + SITES, PRO))} once for the typical case; "
      f"{months_at_cap(20_000 + SITES, PRO)} months at the $40 cap.")
print(f"At the $40 cap a month buys about {int(40 / 0.015) + 500:,} Pro calls or {int(40 / 0.01875):,} Premium calls.")
