# Hosting: Vercel first, Hetzner standing by, Google as the third way

Internet Adventurer runs on **Vercel** with **Neon** Postgres and **Cloudflare R2**. **Hetzner Cloud** is the secondary site, kept
**cold**: written down as code, nothing running, ready in about an hour. **Google Kubernetes Engine** is a worked third option, not
kept warm. Think of it as a house with a spare key at a friend's: you pay nothing for the key, but you need to know where the
door is before the night you're locked out. That's why there's a quarterly drill.

| | A. Vercel (primary) | B. Hetzner (secondary, cold) | C. GKE (third option) |
|---|---|---|---|
| Runs | Vercel Functions, Queues, Cron, CDN | Talos Linux, 3 nodes, Cilium Gateway, Flux | GKE Standard, zonal, Gateway API |
| Database | Neon (serverless, scales to zero) | CloudNativePG, 3 instances | CloudNativePG, 3 instances |
| Object storage | R2: `internetadventurer`, `internetadventurer-backup` | the same R2 buckets | the same R2 buckets |
| Secrets | Vercel environment | SOPS in this repository (Flux decrypts) | SOPS, or Secret Manager |
| Code | this repository, built from `apps/site` (Git deploys) | the app's container and Helm chart (`apps/site/deploy/`) | same as B |
| Infrastructure | `ops/infra/vercel`, `ops/infra/storage` | `ops/infra/hetzner` (`active = false`), `ops/infra/kubernetes` | `ops/infra/kubernetes/gke` |
| Cost a month, today | **≈ $47** | **≈ $0.09** while cold; ≈ $84 active (≈ $36 if Hetzner sells CX23 again) | ≈ $124 |
| Cost a month, 10× today | ≈ $347 | ≈ $85 active | ≈ $125 |
| Time to serve traffic | live | ≈ 1 hour from cold | ≈ 1 hour from nothing |
| Data lost in a failover | none | since the last backup (at most a day) | same as B |

The numbers come from [`models/hosting.py`](models/hosting.py) (output: [`models/hosting.md`](models/hosting.md)), from list prices
read in November 2026. Vercel's measured usage in mid-November 2026 matches the model's "today" line: about $0.80 a day of function
CPU and memory across the team, inside Pro's $20 monthly credit plus a little. The app's **Admin › Costs › Hosting designs** shows
the same table, and the live month-to-date spend sits above it.

## Why this shape

- **Vercel first**: it scales to zero and to a spike without anyone on call, deploys from Git with previews, and gives us Queues,
  Cron and a CDN in one bill. At today's size it costs less than a small cluster. It gets dearer per request as traffic grows (see the 10× line).
- **Hetzner second, and cold**: the cheapest way to own the whole stack if Vercel or Neon has a long outage, changes terms, or
  stops making sense at 10×. Cold costs nothing but discipline: an untested standby is a rumour, hence the drill.
- **R2 stays under every design**: the buckets, backups and map tiles don't move when the compute does, R2 has no egress fees, and
  each bucket keeps its own token (the primary: `S3_*`; the backup bucket, long-term backups only: `BACKUP_S3_*`).
- **GKE third**: for when Google Cloud is where the rest of an organisation lives. It needs the least cluster care, at about 3× Hetzner's price.

Hetzner's price list changed twice in 2026 (April and June). The CX and CAX lines are the cheapest, but in autumn 2026 they couldn't be
ordered, so the standby defaults to `cpx22`. Re-check prices when you run the drill, and update `models/hosting.py` if they moved.

## Failing over to Hetzner (from cold)

What you need: the vault item `internetadventurer infra` (Hetzner, Cloudflare and state credentials), the Talos snapshot id, and the
age key for the SOPS secrets.

1. **Decide.** Fail over when Vercel or Neon has been down for more than an hour, with no fix time given (vercel-status.com,
   neonstatus.com), or when the decision is to move. If Neon is still readable, take a fresh backup first (`ia backup start`), so
   the restore loses nothing.
2. **Build.** `cd ops && direnv allow && mise run plan hetzner`, then apply with the cluster on:
   `tofu -chdir=infra/hetzner apply -var active=true -var 'admin_cidrs=["<your address>/32"]'`. That's about 2 minutes; `monthly_eur`
   in the output is what it now costs.
3. **Bootstrap Talos and the platform.** Follow [`infra/kubernetes/hetzner-talos/README.md`](../infra/kubernetes/hetzner-talos/README.md)
   steps 3–4: talosctl config and bootstrap, Cilium with the Gateway API, the Hetzner CSI driver, cert-manager, CloudNativePG, Flux. That's about 20 minutes.
4. **Restore the database.** CloudNativePG starts empty (`cnpg/cluster.yaml`); the app restores from the newest backup in R2. Flux
   deploys the app (`flux/helmrelease.yaml`); then sign in as the administrator, go to Admin › Backups and pick **Restore** on the latest
   data backup. Each member's data restores under row-level security. That's about 15 minutes for today's data.
5. **Switch DNS.** Point `internetadventurer.com` at the `web_ipv4` output in `ops/infra/dns/dnsconfig.js` and run `dnscontrol push`.
   The records' TTL is 300 s.
6. **Check.** `curl -sI https://internetadventurer.com/api/v1/health`, sign in, open a map (tiles stream from R2), run a sync.

**Coming back:** take a backup on Hetzner, restore it on Vercel (Neon), point DNS back, then `tofu apply -var active=false`. That
deletes the cluster, and billing stops within the hour.

## The quarterly drill

Run steps 2–4 against a scratch hostname (not the live DNS), time each step, write the times here, then destroy it. It costs about €0.20.
A drill that fails is the cheapest way to find out.

| Date | Build | Platform | Restore | Total | Notes |
|---|---|---|---|---|---|
| (first drill due December 2026) | | | | | |
