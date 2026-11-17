# Kubernetes (private cloud): examples, not a running deployment

Internet Adventurer runs on Vercel. These files are the starting point for running it on a private cluster instead,
from the private app repository, with nothing public but the site. The app side (container image, Helm chart, the
self-hosted server) is in the app repository: `deploy/` and `docs/self-hosting.md`.

| Piece | Hetzner | Google |
|---|---|---|
| Cluster | Talos Linux on Hetzner Cloud (`hetzner-talos/`) | GKE Standard (`gke/`) |
| Delivery | Flux: the app repository (private, read-only deploy key) and its Helm chart (`flux/`) | same |
| Database | CloudNativePG in the cluster, three instances, continuous backup to the backup bucket (`cnpg/`) | same |
| Object storage | Hetzner Object Storage (S3): `https://<location>.your-objectstorage.com` | Cloud Storage, S3 interoperability: `https://storage.googleapis.com` with HMAC keys |
| Secrets | SOPS-encrypted files in this repository, decrypted by Flux with an age key (`secrets/`) | same |
| Traffic | Gateway API (Cilium) with cert-manager | GKE Gateway with Google-managed certificates |

Order: cluster → Flux (bootstrapped to this repository) → the age key as a Secret in `flux-system` → the database →
the app. Then sign in as the administrator and finish **Admin › Setup**; set both buckets under Admin › Backups ›
Storage to "Any S3-compatible store" with the endpoints above.
