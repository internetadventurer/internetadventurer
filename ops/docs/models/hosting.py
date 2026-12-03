#!/usr/bin/env python3
# @purpose Monthly cost of each way to host Internet Adventurer: Vercel (primary), Hetzner (cold standby, or active after a failover) and GKE.
# @why  The choice of primary and standby is a money decision as much as a technical one; this keeps the arithmetic and its assumptions in
#       one reviewable place. `python3 ops/docs/models/hosting.py` rewrites hosting.md next to it; the app's Admin › Costs shows the same table.
"""Hosting cost model.

Every price is a list price with the date it was read. Usage is what the site uses today (November 2026: a few members, light traffic)
and at 10x that; the cost forecast (forecast.py) covers growth to millions of members on the primary design.

Run: python3 ops/docs/models/hosting.py [--check]
"""
from __future__ import annotations

import sys
from dataclasses import dataclass, field
from pathlib import Path

EUR_USD = 1.16  # approximate, November 2026; Hetzner bills in EUR

# ---- list prices (read November 2026) ------------------------------------------------------------------------------------------
VERCEL = {"pro": 20.0, "credit": 20.0, "cpu_hour": 0.128, "mem_gb_hour": 0.0106, "build_minute": 0.0033}  # Pro platform fee incl. $20 credit
NEON = {"cu_hour": 0.106, "gb_month": 0.35}                       # Launch plan, no monthly minimum
R2 = {"standard_gb": 0.015, "ia_gb": 0.01}                        # Cloudflare R2; egress free
HETZNER_EUR = {"cpx22": 19.49, "cx23": 5.49, "ipv4": 0.50, "lb11": 7.49, "volume_gb": 0.0572, "snapshot_gb": 0.0143}  # June 2026 list, excl. VAT
GKE = {"mgmt_hour": 0.10, "free_credit": 74.40, "e2_standard_2": 49.0, "lb_rule_hour": 0.025, "pd_balanced_gb": 0.10}  # us-east4 ~ us-central1
HOURS = 730


@dataclass
class Usage:
    """What the site uses in a month."""
    name: str
    fn_cpu_hours: float      # Vercel Active CPU
    fn_mem_gb_hours: float   # Vercel provisioned memory
    build_minutes: float     # Vercel builds of this project
    db_cu_hours: float       # Neon compute (scales to zero between requests)
    db_gb: float             # Postgres size
    store_gb: float          # R2 primary bucket (the 120 GB map tiles are most of it)
    longterm_gb: float       # R2 backup bucket (monthly and yearly backups)


TODAY = Usage("today", fn_cpu_hours=90, fn_mem_gb_hours=1300, build_minutes=2000, db_cu_hours=120, db_gb=2, store_gb=130, longterm_gb=4)
TEN_X = Usage("10x today", fn_cpu_hours=900, fn_mem_gb_hours=13000, build_minutes=2000, db_cu_hours=730, db_gb=20, store_gb=160, longterm_gb=40)


@dataclass
class Design:
    name: str
    role: str
    lines: dict[str, float] = field(default_factory=dict)
    note: str = ""

    @property
    def total(self) -> float:
        return round(sum(self.lines.values()), 2)


def storage(u: Usage) -> float:
    """R2 serves every design: the buckets and backups don't move when the compute does."""
    return u.store_gb * R2["standard_gb"] + u.longterm_gb * R2["ia_gb"]


def vercel(u: Usage) -> Design:
    usage = u.fn_cpu_hours * VERCEL["cpu_hour"] + u.fn_mem_gb_hours * VERCEL["mem_gb_hour"] + u.build_minutes * VERCEL["build_minute"]
    return Design("Vercel + Neon + R2", "primary", {
        "Vercel Pro (incl. $20 usage credit)": VERCEL["pro"],
        "Vercel usage beyond the credit": max(0.0, usage - VERCEL["credit"]),
        "Neon Postgres (Launch)": u.db_cu_hours * NEON["cu_hour"] + u.db_gb * NEON["gb_month"],
        "Cloudflare R2 (both buckets)": storage(u),
    }, "Scales to zero; pay for what runs. Spend is watched by Admin › Costs and the cost guard.")


def hetzner_cold(u: Usage) -> Design:
    return Design("Hetzner (cold standby)", "secondary, standing by", {
        "Servers (none while cold)": 0.0,
        "Talos image snapshot (~1 GB)": HETZNER_EUR["snapshot_gb"] * 1 * EUR_USD,
        "Quarterly failover drill (3 nodes + LB for 2 h, averaged)": (3 * (HETZNER_EUR["cpx22"] + HETZNER_EUR["ipv4"]) + HETZNER_EUR["lb11"]) / HOURS * 2 / 3 * EUR_USD,
    }, "Infrastructure as code, nothing running. About an hour to stand up from the latest backup (RPO: the last backup, at most a day).")


def hetzner_active(u: Usage, node: str = "cpx22") -> Design:
    nodes = 3
    return Design(f"Hetzner active (3x {node.upper()}, Talos)", "after a failover", {
        "Nodes and IPv4": nodes * (HETZNER_EUR[node] + HETZNER_EUR["ipv4"]) * EUR_USD,
        "Load balancer LB11": HETZNER_EUR["lb11"] * EUR_USD,
        "Volumes for CloudNativePG (3 x 20 GB)": 3 * 20 * HETZNER_EUR["volume_gb"] * EUR_USD,
        "Cloudflare R2 (both buckets)": storage(u),
    }, "Fixed price whatever the traffic, until the nodes are full; you run the cluster, the database and its upgrades.")


def gke(u: Usage) -> Design:
    return Design("GKE Standard (zonal, 2x e2-standard-2)", "third option", {
        "Cluster management (covered by the free-tier credit for one zonal cluster)": max(0.0, GKE["mgmt_hour"] * HOURS - GKE["free_credit"]),
        "Nodes": 2 * GKE["e2_standard_2"],
        "Load balancer forwarding rule": GKE["lb_rule_hour"] * HOURS,
        "Persistent disks for CloudNativePG (3 x 20 GB)": 60 * GKE["pd_balanced_gb"],
        "Cloudflare R2 (both buckets)": storage(u),
    }, "Managed control plane and Google-managed certificates; the dearest per unit of compute.")


def table(u: Usage) -> list[Design]:
    return [vercel(u), hetzner_cold(u), hetzner_active(u), hetzner_active(u, "cx23"), gke(u)]


def render() -> str:
    out = ["<!-- Generated by ops/docs/models/hosting.py; edit the script, not this file. -->", "# Hosting cost model", "",
           f"List prices read November 2026 (Hetzner in EUR, converted at {EUR_USD}). Monthly, USD, excluding VAT.", ""]
    for u in (TODAY, TEN_X):
        out += [f"## {u.name.capitalize()}", "", "| Design | Role | Per month |", "|---|---|---:|"]
        out += [f"| {d.name} | {d.role} | ${d.total:,.2f} |" for d in table(u)]
        out.append("")
    v, c = vercel(TODAY), hetzner_cold(TODAY)
    out += ["## What we run", "", f"Vercel as primary with Hetzner as cold standby: **${v.total + c.total:,.2f} a month today** "
            f"(${v.total:,.2f} + ${c.total:,.2f}).", ""]
    for d in table(TODAY):
        out += [f"### {d.name}", "", d.note, ""] + [f"- {k}: ${val:,.2f}" for k, val in d.lines.items()] + [""]
    return "\n".join(out).rstrip() + "\n"


def main() -> int:
    target = Path(__file__).with_name("hosting.md")
    text = render()
    if "--check" in sys.argv:
        if not target.exists() or target.read_text() != text:
            print("hosting.md is stale: run python3 ops/docs/models/hosting.py")
            return 1
        return 0
    target.write_text(text)
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
