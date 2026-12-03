# Internet Adventurer operations

How Internet Adventurer runs in production: its infrastructure as code, the scheduled data jobs and every operational
how-to. The app it runs is beside it in [`apps/site`](../apps/site); the product docs are in [`docs/`](../docs/README.md).

```text
ops/
  README.md                      this page
  mise.toml  .envrc              tool versions (OpenTofu, dnscontrol, uv…); credentials from the vault, in memory only (`use vault`)
  infra/                         infrastructure as code (OpenTofu; state encrypted in R2)
    storage/                     Cloudflare R2: internetadventurer (everything the site uses) and internetadventurer-backup (long-term backups)
    vercel/                      design A, the primary: the Vercel project, region, Node, Git deploys, domains, non-secret settings
    hetzner/                     design B, the cold standby: network, firewall, Talos nodes, load balancer; nothing exists until active = true
    kubernetes/                  what runs on a cluster (B or C): Flux, CloudNativePG, SOPS secrets, Talos patch, GKE (design C)
    github/                      the repositories (this one and internetadventurer/data): protect main, security updates, Actions variables
    dns/                         internetadventurer.com on Cloudflare, registered at Porkbun (dnscontrol): the site, Resend, Email Routing, DMARC
  jobs/                          scheduled data jobs that talk to the app over its cron-secret API
    places/enrich.py             open places enrichment (monthly)
    places/fsq_os_to_r2.py       Foursquare Open Source Places, the whole world, into the bucket (monthly)
    protomaps-to-r2.sh           map tiles refresh (monthly)
  org/local.yml                  who we are to the operations core (names, internal domain, resolver, log collector), kept for
                                 when the organisation's own services exist; nothing reads it today
  docs/                          every operational how-to (index: docs/README.md)
    laptop-from-zero.md          a new laptop, locked down and ready to build
    developer-from-zero.md       a new developer: access, accounts, the repository, a first change
    deploy-from-zero.md          a new production site from nothing, in order
    self-hosting.md              off Vercel: the container, Helm, Hetzner, Google
    release-sdks.md              the client libraries to npm, PyPI, Packagist, Go and RubyGems
    release-mobile.md            the phone app through EAS to the stores, and over-the-air fixes
    release-open-data.md         the open data release: build, pull into the app, ship, and contributions back
    hosting.md                   the three designs, what each costs, failing over to Hetzner and the quarterly drill
    operations.md                running the service: dependencies, cost modes, storage, offline mode, backups, the ia CLI, scheduled work
    runbook.md                   symptom → cause → fix, for whoever is on call
    dns-migration.md             the registrar and DNS for every domain
    models/                      cost models: hosting.py (designs), forecast.py (growth), paid_places_model.py
../.github/workflows/ops-*.yml   ops-places, ops-protomaps, ops-fsq-os (the jobs) and ops-ci (checks for this folder); dormant while Actions is paused
```

## Where it fits

| Part | Where | Owns |
|---|---|---|
| Machines | the operations core, [dustinwhittle/operations](https://github.com/dustinwhittle/operations) (generic, not in this repository) | hardening, packages, stacks, dotfiles, the bootstrap |
| Production | `ops/` (here) | infrastructure, scheduled data jobs, runbooks |
| Product | `apps/site` (here) | the app and its runtime operations: Admin, the `ia` CLI, cost guard, offline mode, backups, storage layout |

The app never depends on `ops/` at run time: it reads its settings from Vercel and its data from Postgres and R2. `ops/` creates those
resources and runs the long jobs; the app's Admin › Data starts the jobs through the GitHub API (the repository is set in
Admin › Settings › Operations repository: `internetadventurer/internetadventurer`).

GitHub Actions is paused (billing), so the workflows don't run: a job started from Admin › Data waits until Actions is
back. Meanwhile run the jobs by hand (`uv run ops/jobs/places/enrich.py`, `uv run ops/jobs/places/fsq_os_to_r2.py`,
`bash ops/jobs/protomaps-to-r2.sh`, from the repository root); [docs/operations.md](docs/operations.md) has the schedule.

## Where it runs

Vercel is the primary (design A), Hetzner Cloud the cold standby (design B: code, no servers, about an hour to stand up), and GKE a
worked third option (design C). All three share the R2 buckets, so backups and map tiles never move. Today that costs about **$47 a
month** for Vercel, Neon and R2, plus about **$0.09** for the standby. [docs/hosting.md](docs/hosting.md) has the comparison, the
reasons, the failover steps and the drill.

## A new machine

Start with [docs/laptop-from-zero.md](docs/laptop-from-zero.md) (a locked-down laptop, then this repository), then
[docs/developer-from-zero.md](docs/developer-from-zero.md). From a ready machine:

```sh
gh repo clone internetadventurer/internetadventurer && cd internetadventurer && mise run setup
```

## Infrastructure as code

Each stack in `ops/infra` keeps its state in the `internetadventurer-tofu-state` R2 bucket, encrypted on your machine before upload (OpenTofu
AES-GCM, enforced) with a passphrase from the vault. Credentials come from the vault item `internetadventurer infra` through `ops/.envrc`:
`CLOUDFLARE_API_TOKEN`, `VERCEL_API_TOKEN`, `GITHUB_TOKEN`, `TF_VAR_state_passphrase`, `TF_VAR_state_account_id`, `TF_VAR_account_id`,
`TF_VAR_team_id`, `TF_VAR_project_id`, `TF_VAR_app_repository`, `TF_VAR_owner`, `GCP_PROJECT`, `HCLOUD_TOKEN` (design B; a token for the
`internetadventurer` Hetzner project).

```sh
cd ops && direnv allow                 # once, after reading .envrc
mise install
mise run plan storage                  # or vercel, github, hetzner; review, then: tofu -chdir=infra/storage apply
mise run hosting                       # the hosting cost model, rewrites docs/models/hosting.md
mise run dns-preview                   # then: cd infra/dns && dnscontrol push
```

First run, once: create the state bucket (`pnpm dlx wrangler r2 bucket create internetadventurer-tofu-state`). The main bucket, the Vercel
project and its apex domain already exist and are adopted by `imports.tf`; plan until the diff is empty before the first apply. Secrets are
never managed here (they would land in state): they are set in Vercel and GitHub from the vault, and the app's Admin › Operations names any
that are missing. DNS is additive (`NO_PURGE`) until the live zone has been reviewed. The move from Google Cloud DNS to Cloudflare and Porkbun
is in [docs/dns-migration.md](docs/dns-migration.md).

## Checks

`mise run ops:check` from the repository root (also part of `mise run check`): OpenTofu formatting, the jobs' Python (ruff) and shell
(shellcheck), and the hosting cost table against its model. `ops-ci` adds `tofu validate` per stack and `dnscontrol check`; while
Actions is paused, run those yourself after changing a stack (`tofu -chdir=infra/<stack> init -backend=false && tofu -chdir=infra/<stack> validate`,
`cd infra/dns && dnscontrol check`).
Every file here starts with `@purpose` and `@why`.
