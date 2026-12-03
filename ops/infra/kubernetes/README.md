# Kubernetes: what runs on a cluster (designs B and C)

Internet Adventurer runs on Vercel (design A). These files are what a cluster needs to run it instead: on **Hetzner Cloud with Talos
Linux** (design B, the cold standby; its servers are `ops/infra/hetzner`) or on **GKE Standard** (design C, `gke/`). The app side
(container image, Helm chart, the self-hosted server) is in [`apps/site/deploy/`](../../../apps/site/deploy) and
[`ops/docs/self-hosting.md`](../../docs/self-hosting.md). The costs, the
reasons and the failover steps are in [`ops/docs/hosting.md`](../../docs/hosting.md).

| Piece | Hetzner | Google |
|---|---|---|
| Cluster | Talos Linux on Hetzner Cloud (`hetzner-talos/`) | GKE Standard (`gke/`) |
| Delivery | Flux: this repository (private, read-only deploy key), limited to the Helm chart in `apps/site/deploy/helm/` (`flux/`) | same |
| Database | CloudNativePG in the cluster, three instances, restored from the app's latest backup; continuous WAL backup to the backup bucket while it runs (`cnpg/`) | same |
| Object storage | the same R2 buckets as Vercel (`internetadventurer`, `internetadventurer-backup`): no data moves on failover, no egress fees | same |
| Secrets | SOPS-encrypted files in this repository, decrypted by Flux with an age key (`secrets/`) | same |
| Traffic | Gateway API (Cilium) with cert-manager | GKE Gateway with Google-managed certificates |

Order: cluster → Flux (bootstrapped to this repository) → the age key as a Secret in `flux-system` → the database →
the app. Then sign in as the administrator, restore the latest backup (Admin › Backups) and check **Admin › Setup**; the buckets
stay the R2 ones, so Admin › Backups › Storage needs no change.
