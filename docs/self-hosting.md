<img src="assets/banner-self-hosting.svg" alt="Self-hosting: The same site on your own Kubernetes cluster, Vercel optional." width="100%" />

Internet Adventurer runs on **Vercel by default**: push to `main`, Vercel builds and deploys, Vercel Cron runs the
scheduler and Vercel Queues run the sync. Nothing here changes that. This page is the second path: the same app from a
private repository on your own Kubernetes cluster (Talos on Hetzner, GKE on Google, or any cluster), with nothing
public but the site itself.

Like a franchise kit: the recipe (the code, `vercel.json`) is the same everywhere; only the kitchen differs.

## What replaces what

| On Vercel | Self-hosted | Where |
|---|---|---|
| Functions + routing (`vercel.json`) | one container, `server/node.ts`, reading the same `vercel.json` (rewrites, header rules, redirects) and adding the computed CSP | `deploy/Containerfile` |
| Vercel Cron (`*/30 * * * *`) | a Kubernetes CronJob calling `/api/v1/vercel/cron/schedule` with `CRON_SECRET` | `deploy/helm/…/scheduler.yaml` |
| Vercel Queues | `QUEUE_MODE=local`: the database queue, drained in-process | set by the image |
| Build step `npm run db:migrate` | an init container running the same migration | `deploy/helm/…/deployment.yaml` |
| Neon | CloudNativePG in the cluster (replicas, point-in-time recovery, backups to the backup bucket) | ops repo |
| Cloudflare R2 | Hetzner Object Storage on Hetzner, Google Cloud Storage (S3 interoperability) on Google: set the provider to "Any S3-compatible store" in Admin › Backups › Storage | Admin |
| Vercel environment variables | a Kubernetes Secret, written by Flux from SOPS-encrypted files in the ops repo | ops repo |
| Vercel's CDN and TLS | the Gateway (Gateway API) with cert-manager; a CDN in front is optional | ops repo |

Everything that isn't a key is set in **Admin › Setup** after the first start, exactly as on Vercel.

## Run it

```sh
npm ci && (cd web && npm ci && npm run build)
DATABASE_URL=… BETTER_AUTH_URL=https://your.site BETTER_AUTH_SECRET=… npm run db:migrate
DATABASE_URL=… BETTER_AUTH_URL=https://your.site BETTER_AUTH_SECRET=… npm start      # :3000
```

Container: `docker build -f deploy/Containerfile -t ghcr.io/<owner>/internetadventurer:<sha> .` (or run the
**Container image** workflow by hand: it builds and pushes to GHCR; it never runs on its own). Kubernetes: the chart in
`deploy/helm/internetadventurer` (values: image, `siteUrl`, `ownerEmail`, `existingSecret`); the cluster, database,
storage and secrets for Hetzner and Google are in `internetadventurer-operations` under `ia/infra/kubernetes/`.

Probes: `/healthz` (the process) and `/api/v1/health` (the database too). The browser test suite runs against
`server/node.ts`, so this path is tested on every change.

## Not yet

These are examples to start from, not a running deployment: no cluster exists yet, and the image workflow is
manual. Vercel-only extras (Speed Insights, billed spend in Admin › Costs) are simply absent when self-hosted.
