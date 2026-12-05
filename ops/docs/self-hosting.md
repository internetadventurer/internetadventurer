# Self-hosting

The same site on your own Kubernetes cluster, Vercel optional.

Internet Adventurer runs on **Vercel** (the primary): push to `main`, Vercel builds and deploys, Vercel Cron runs the
scheduler and Vercel Queues run the sync. This page is the other path: the same app from this repository on a
Kubernetes cluster. **Hetzner Cloud with Talos is the secondary site, kept cold**: `ops/` has it as code
(`ops/infra/hetzner`, `active = false`), nothing runs, and a failover builds it in about an hour from the latest backup. GKE is
a worked third option. The comparison and the failover steps are in `ops/docs/hosting.md`.

Like a franchise kit: the recipe (the code, `vercel.json`) is the same everywhere; only the kitchen differs.

## What replaces what

| On Vercel | Self-hosted | Where |
|---|---|---|
| Functions + routing (`vercel.json`) | one container, `server/node.ts`, reading the same `vercel.json` (rewrites, header rules, redirects) and adding the computed CSP | `apps/site/deploy/Containerfile` |
| Vercel Cron (`*/30 * * * *` and `41 * * * *`) | two Kubernetes CronJobs calling `/api/v1/vercel/cron/schedule` and `/api/v1/vercel/reference` with `CRON_SECRET` | `apps/site/deploy/helm/…/scheduler.yaml` |
| Vercel Queues | `QUEUE_MODE=local`: the database queue, drained in-process | set by the image |
| Build step `pnpm run db:migrate` | an init container running the same migration | `apps/site/deploy/helm/…/deployment.yaml` |
| Neon | CloudNativePG in the cluster (three instances, restored from the app's latest backup, WAL archived to the backup bucket) | `ops/infra/kubernetes/cnpg` |
| Cloudflare R2 | the same R2 buckets and keys: nothing to move on a failover, and no egress fees (any S3 store works too: Admin › Backups › Storage) | Admin |
| Vercel environment variables | a Kubernetes Secret, written by Flux from SOPS-encrypted files | `ops/infra/kubernetes/secrets` |
| Vercel's CDN and TLS | the Gateway (Gateway API) with cert-manager; a CDN in front is optional | `ops/infra/kubernetes` |

Everything that isn't a key is set in **Admin › Setup** after the first start, exactly as on Vercel.

## Run it

```sh
pnpm install --frozen-lockfile && pnpm turbo run build        # at the repository root
cd apps/site
DATABASE_URL=… BETTER_AUTH_URL=https://your.site BETTER_AUTH_SECRET=… pnpm run db:migrate
DATABASE_URL=… BETTER_AUTH_URL=https://your.site BETTER_AUTH_SECRET=… pnpm start      # :3000
```

Container, from the repository root: `podman build --format docker -f apps/site/deploy/Containerfile -t ghcr.io/<owner>/internetadventurer:<sha> .`
(`--format docker` keeps the health check; `buildah build` and `docker build` take the same file). Or run the **Container image**
workflow by hand once GitHub Actions is back: it builds with Buildah, pushes to GHCR with build provenance, and never runs on its own. Kubernetes: the chart in
`apps/site/deploy/helm/internetadventurer` (values: image, `siteUrl`, `ownerEmail`, `existingSecret`); the cluster, database,
storage and secrets for Hetzner and Google are in `ops/infra/kubernetes/`.

Probes: `/healthz` (the process) and `/api/v1/health` (the database too). The browser test suite runs against
`server/node.ts`, so this path is tested on every change.

## Not yet

These are examples to start from, not a running deployment: no cluster exists yet, and the image workflow is
manual. Vercel-only extras (Speed Insights, billed spend in Admin › Costs) are simply absent when self-hosted.
