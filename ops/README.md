# Internet Adventurer operations

This repository is the [operations core](../docs/overview.md) plus **Internet Adventurer's own layer**. The core (everything outside `ia/`,
`org/local.yml` and the `ia-*` workflows) is merged from upstream and never edited here; our layer adds only files the core never touches, so
`git merge upstream/main` stays clean. The app itself lives in the `internetadventurer.com` repository.

```text
org/local.yml                    who we are to the core: names, internal domain, git host, resolver, log collector (one file)
ia/
  README.md                      this page
  mise.toml  .envrc              tool versions; credentials from the vault, in memory only (`use vault`)
  infra/                         infrastructure as code (OpenTofu; state encrypted in R2)
    storage/                     Cloudflare R2: internetadventurer (everything the site uses) and internetadventurer-backup (long-term backups)
    vercel/                      design A, the primary: the Vercel project, region, Node, Git deploys, domains, non-secret settings
    hetzner/                     design B, the cold standby: network, firewall, Talos nodes, load balancer; nothing exists until active = true
    kubernetes/                  what runs on a cluster (B or C): Flux, CloudNativePG, SOPS secrets, Talos patch, GKE (design C)
    github/                      both repositories: protect main, security updates, Actions variables
    dns/                         internetadventurer.com on Cloudflare, registered at Porkbun (dnscontrol): the site, Resend, Email Routing, DMARC
  jobs/                          scheduled data jobs that talk to the app over its cron-secret API
    places/enrich.py             open places enrichment (monthly)
    places/fsq_os_to_r2.py       Foursquare Open Source Places, the whole world, into the bucket (monthly)
    protomaps-to-r2.sh           map tiles refresh (monthly)
  docs/                          every operational how-to (index: docs/README.md)
    README.md                    the index, and links to the app's engineering docs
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
.github/workflows/ia-*.yml       ia-places, ia-protomaps, ia-fsq-os (the jobs), ia-ci (checks for this layer), ia-upstream (weekly core merge)
```

## Three streams, one direction of dependency

| Stream | Repository | Owns | Changes by |
|---|---|---|---|
| Platform | Alyrova, the operations core (public, generic; the bootstrap lives in its `bootstrap/`) | machines: hardening, packages, stacks, dotfiles, the `aly` command, the bootstrap | the core's maintainers; we send generic improvements upstream |
| Organisation | `internetadventurer-operations` (this one, private) | who we are, our infrastructure, scheduled data jobs, runbooks | pull requests here; `tofu plan` and `dnscontrol preview` in review |
| Product | `internetadventurer.com` (private) | the app and its runtime operations: Admin, the `ia` CLI, cost guard, offline mode, backups, storage layout | `ia deploy` (every check first) |

The product never depends on this repository at run time: it reads its settings from Vercel and its data from Postgres and R2. This repository
creates those resources and runs the long jobs; the app's Admin › Data starts the jobs here through the GitHub API (the repository is set in
Admin › Settings › Operations repository).

## Where it runs

Vercel is the primary (design A), Hetzner Cloud the cold standby (design B: code, no servers, about an hour to stand up), and GKE a
worked third option (design C). All three share the R2 buckets, so backups and map tiles never move. Today that costs about **$47 a
month** for Vercel, Neon and R2, plus about **$0.09** for the standby. [docs/hosting.md](docs/hosting.md) has the comparison, the
reasons, the failover steps and the drill.

## A new machine

1. Run the Alyrova bootstrap (`bootstrap/get.sh`, verified by the SHA-256 we publish with each release) with `--vault --role developer`
   and `--ops-url` pointing at this repository. It is private: pass `--git-token-item "ops git token"` so the read-only token comes from
   the vault. Machines then follow this repository (`org_git` in `org/local.yml`), including the daily update.
2. `aly project add <app repository URL>` clones the app, trusts its `mise.toml`, installs Node, Python and the rest, and runs its `setup` task.

`org/org.env` (written by `org/bootstrap/org-init.sh`, never committed) holds the shell-side answers. Ours:

| Setting | Value |
|---|---|
| `ALYROVA_REPO_URL` | this repository over https |
| `GIT_AUTH`, `GIT_TOKEN_ITEM` | `token`, `ops git token` (a fine-grained GitHub token with contents:read on this repository) |
| `VAULT_URL` | `https://vault.cloud.internetadventurer.com` (Vaultwarden) |
| `BOOTSTRAP_TARBALL_URL` | the core's `v1` release `alyrova-bootstrap.tar.gz` (and its published SHA-256) |
| `ORG_NAME`, `ORG_DOMAIN`, `INTERNAL_DOMAIN` | Internet Adventurer, internetadventurer.com, internal.internetadventurer.com |
| `DNS_PROVIDER` | `cloudflare` (registrar: Porkbun; see `ia/docs/dns-migration.md`) |

## Standing up the organisation's own services

Internet Adventurer runs its own resolver, log collector and vault under `cloud.internetadventurer.com`, built with the core's templates:
`org/tofu/hetzner-backend` (a private network with a WireGuard gateway as the only public address; `org_cloud` in `org/local.yml`),
`org/tofu/vault-config`, `org/server/cloud-init.yaml.tpl` for the hosts, `org/dns/unbound` for the resolver. Until they run, machines fall back to the public resolver (`org_dns.fallback`) and logs buffer locally (1 GB).
Their DNS records go in `ia/infra/dns/dnsconfig.js` (commented placeholders today).

## Infrastructure as code

Each stack in `ia/infra` keeps its state in the `internetadventurer-tofu-state` R2 bucket, encrypted on your machine before upload (OpenTofu
AES-GCM, enforced) with a passphrase from the vault. Credentials come from the vault item `internetadventurer infra` through `ia/.envrc`:
`CLOUDFLARE_API_TOKEN`, `VERCEL_API_TOKEN`, `GITHUB_TOKEN`, `TF_VAR_state_passphrase`, `TF_VAR_state_account_id`, `TF_VAR_account_id`,
`TF_VAR_team_id`, `TF_VAR_project_id`, `TF_VAR_app_repository`, `TF_VAR_owner`, `TF_VAR_core_repository` (optional), `GCP_PROJECT`,
`HCLOUD_TOKEN` (design B; a token for the `internetadventurer` Hetzner project).

```sh
cd ia && direnv allow                  # once, after reading .envrc
mise install
mise run plan storage                  # or vercel, github, hetzner; review, then: tofu -chdir=infra/storage apply
mise run hosting                       # the hosting cost model, rewrites docs/models/hosting.md
mise run dns-preview                   # then: cd infra/dns && dnscontrol push
```

First run, once: create the state bucket (`npx wrangler r2 bucket create internetadventurer-tofu-state`). The main bucket, the Vercel project
and its apex domain already exist and are adopted by `imports.tf`; plan until the diff is empty before the first apply. Secrets are never
managed here (they would land in state): they are set in Vercel and GitHub from the vault, and the app's Admin › Operations names any that are
missing. DNS is additive (`NO_PURGE`) until the live zone has been reviewed. The move from Google Cloud DNS to Cloudflare and Porkbun is in `docs/dns-migration.md`; Dustin's own domains are in `../dw/infra/dns`.

## Keeping current

- **Core:** `ia-upstream` opens a pull request every Tuesday merging `upstream/main` (the generated docs are rebuilt in the same PR, because
  they include our files). Review what the core changed; our files never conflict.
- **Our tools and providers:** the core's weekly `lock` job covers mise; bump `ia/mise.toml` and the provider constraints in a PR.
- **The core's name:** the core is Alyrova (commands `aly` and `alyrova`, settings `ALYROVA_*`, vault items `alyrova …`). When its
  repository moves to `alyrova/operations`, this one keeps its name: set `TF_VAR_core_repository=alyrova/operations` and apply
  `ia/infra/github` (it updates the `UPSTREAM_REPOSITORY` variable `ia-upstream` reads), then `git remote set-url upstream
  https://github.com/alyrova/operations`. GitHub redirects the old address in between.
- **Ideas for the core:** anything generic goes upstream as an option, never as a local patch.
