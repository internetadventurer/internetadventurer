/**
 * Hosting designs and what each costs a month: Vercel (primary, what runs), Hetzner (the cold standby, and what it costs once
 * active after a failover) and GKE (the third option). The same model as the operations repository's
 * ia/docs/models/hosting.py (where the reasons, the failover steps and the drill are written down); list prices read
 * November 2026. Admin › Costs › Hosting designs shows it next to this month's real spend.
 */
const EUR_USD = 1.16;   // approximate, November 2026; Hetzner bills in EUR
const HOURS = 730;
const PRICE = {
  vercel: { pro: 20, credit: 20, cpuHour: 0.128, memGbHour: 0.0106, buildMinute: 0.0033 },
  neon: { cuHour: 0.106, gbMonth: 0.35 },
  r2: { standardGb: 0.015, iaGb: 0.01 },
  hetznerEur: { cpx22: 19.49, cx23: 5.49, ipv4: 0.5, lb11: 7.49, volumeGb: 0.0572, snapshotGb: 0.0143 },
  gke: { mgmtHour: 0.1, freeCredit: 74.4, e2Standard2: 49, lbRuleHour: 0.025, pdGb: 0.1 },
} as const;

type Usage = { cpuHours: number; memGbHours: number; buildMinutes: number; dbCuHours: number; dbGb: number; storeGb: number; longTermGb: number };
/** Today (November 2026) and ten times that; Vercel's measured usage matched "today" in mid-November. */
const USAGE: Record<"today" | "tenx", Usage> = {
  today: { cpuHours: 90, memGbHours: 1300, buildMinutes: 2000, dbCuHours: 120, dbGb: 2, storeGb: 130, longTermGb: 4 },
  tenx: { cpuHours: 900, memGbHours: 13000, buildMinutes: 2000, dbCuHours: 730, dbGb: 20, storeGb: 160, longTermGb: 40 },
};

export type Design = { id: string; name: string; role: "primary" | "standby" | "failover" | "option"; lines: { label: string; usd: number }[];
  total: number; ready: string; note: string };
const round = (x: number) => Math.round(x * 100) / 100;
const design = (d: Omit<Design, "total">): Design => ({ ...d, lines: d.lines.map((l) => ({ ...l, usd: round(l.usd) })), total: round(d.lines.reduce((a, l) => a + l.usd, 0)) });
/** R2 serves every design: the buckets and backups don't move when the compute does. */
const r2 = (u: Usage) => ({ label: "Cloudflare R2 (both buckets)", usd: u.storeGb * PRICE.r2.standardGb + u.longTermGb * PRICE.r2.iaGb });

function hetznerActive(u: Usage, node: "cpx22" | "cx23"): Design {
  const h = PRICE.hetznerEur;
  return design({ id: `hetzner-${node}`, name: `Hetzner active (3 × ${node.toUpperCase()}, Talos)`, role: "failover", ready: "≈ 1 hour from cold",
    note: node === "cx23" ? "The cheapest line, when Hetzner offers it again (not orderable in autumn 2026)." : "What the standby builds by default.",
    lines: [{ label: "Nodes and IPv4", usd: 3 * (h[node] + h.ipv4) * EUR_USD }, { label: "Load balancer LB11", usd: h.lb11 * EUR_USD },
      { label: "Volumes for CloudNativePG (3 × 20 GB)", usd: 60 * h.volumeGb * EUR_USD }, r2(u)] });
}

/** Every design's monthly cost at a usage level. */
export function designs(level: keyof typeof USAGE = "today"): Design[] {
  const u = USAGE[level], v = PRICE.vercel, h = PRICE.hetznerEur, g = PRICE.gke;
  const usage = u.cpuHours * v.cpuHour + u.memGbHours * v.memGbHour + u.buildMinutes * v.buildMinute;
  return [
    design({ id: "vercel", name: "Vercel + Neon + R2", role: "primary", ready: "live", note: "Scales to zero; pay for what runs. What the site runs on.",
      lines: [{ label: "Vercel Pro (incl. $20 usage credit)", usd: v.pro }, { label: "Vercel usage beyond the credit", usd: Math.max(0, usage - v.credit) },
        { label: "Neon Postgres (Launch)", usd: u.dbCuHours * PRICE.neon.cuHour + u.dbGb * PRICE.neon.gbMonth }, r2(u)] }),
    design({ id: "hetzner-cold", name: "Hetzner (cold standby)", role: "standby", ready: "≈ 1 hour",
      note: "Code, no servers: ia/infra/hetzner with active = false. Data since the last backup is at risk (at most a day).",
      lines: [{ label: "Servers (none while cold)", usd: 0 }, { label: "Talos image snapshot (≈ 1 GB)", usd: h.snapshotGb * EUR_USD },
        { label: "Quarterly failover drill (2 h, averaged)", usd: ((3 * (h.cpx22 + h.ipv4) + h.lb11) / HOURS) * 2 / 3 * EUR_USD }] }),
    hetznerActive(u, "cpx22"),
    hetznerActive(u, "cx23"),
    design({ id: "gke", name: "GKE Standard (zonal, 2 × e2-standard-2)", role: "option", ready: "≈ 1 hour from nothing",
      note: "Managed control plane; the dearest per unit of compute.",
      lines: [{ label: "Cluster management (free-tier credit covers one zonal cluster)", usd: Math.max(0, g.mgmtHour * HOURS - g.freeCredit) },
        { label: "Nodes", usd: 2 * g.e2Standard2 }, { label: "Load balancer forwarding rule", usd: g.lbRuleHour * HOURS },
        { label: "Persistent disks for CloudNativePG (3 × 20 GB)", usd: 60 * g.pdGb }, r2(u)] }),
  ];
}

/** What Admin › Costs shows: both levels, and the total of what runs (the primary plus the standby). */
export function overview() {
  const today = designs("today"), tenx = designs("tenx");
  const running = round(today.find((d) => d.id === "vercel")!.total + today.find((d) => d.id === "hetzner-cold")!.total);
  return { priced: "2026-11", eur_usd: EUR_USD, running, today, tenx,
    docs: "https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/hosting.md" };
}
