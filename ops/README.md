# Internet Adventurer operations

This repository is the [operations core](../docs/overview.md) plus **Internet Adventurer's own layer**. The core (everything outside `ia/`,
`org/local.yml` and the `ia-*` workflows) is merged from upstream and never edited here; our layer adds only files the core never touches, so
`git merge upstream/main` stays clean. The app itself lives in the `internetadventurer.com` repository.

```text
org/local.yml                    who we are to the core: names, internal domain, resolver, log collector (one file)
ia/
  README.md                      this page
  mise.toml  .envrc              tool versions; credentials from the vault, in memory only (`use vault`)
  infra/                         infrastructure as code
    storage/                     Cloudflare R2: the main bucket (media/ backups/ cache/ tiles/), the Infrequent Access archive, the private tiles bucket (served by the app at /tiles/)
    vercel/                      the Vercel project: region, Node, Git deploys, domains, non-secret settings
    github/                      both repositories: protect main, security updates, Actions variables
    dns/                         internetadventurer.com on Google Cloud DNS (dnscontrol): the site, Resend email, DMARC
  jobs/                          scheduled data jobs that talk to the app over its cron-secret API
    places/enrich.py             open places enrichment (monthly)
    protomaps-to-r2.sh           map tiles refresh (monthly)
  docs/
    operations.md                running the service: dependencies, cost modes, storage layout, offline mode, backups, the ia CLI, scheduled work, runbook
    runbook.md                   symptom → cause → fix, for whoever is on call
    models/                      cost forecast and paid-places cost model (python3 ia/docs/models/forecast.py)
.github/workflows/ia-*.yml       ia-places, ia-protomaps (the jobs), ia-ci (checks for this layer), ia-upstream (weekly core merge)
```

## Three streams, one direction of dependency

| Stream | Repository | Owns | Changes by |
|---|---|---|---|
| Platform | `operations`, `operations-bootstrap` (public, generic) | machines: hardening, packages, stacks, dotfiles, `w`, the bootstrap | the core's maintainers; we send generic improvements upstream |
| Organisation | `internetadventurer-operations` (this one, private) | who we are, our infrastructure, scheduled data jobs, runbooks | pull requests here; `tofu plan` and `dnscontrol preview` in review |
| Product | `internetadventurer.com` (private) | the app and its runtime operations: Admin, the `ia` CLI, cost guard, offline mode, backups, storage layout | `ia deploy` (every check first) |

The product never depends on this repository at run time: it reads its settings from Vercel and its data from Postgres and R2. This repository
creates those resources and runs the long jobs; the app's Admin › Data starts the jobs here through the GitHub API (`IA_OPS_REPOSITORY`).

## A new machine

1. Run the bootstrap one-liner from `operations-bootstrap` with `--vault --role developer`, pointing it at this repository (`--ops-url`, or
   `DEVBOX_REPO_URL` in `org/org.env`). Machines then follow this repository, including the daily update.
2. `w project add <app repository URL>` clones the app, trusts its `mise.toml`, installs Node, Python and the rest, and runs its `setup` task.

`org/org.env` (written by `org/bootstrap/org-init.sh`, never committed) holds the shell-side answers. Ours:

| Setting | Value |
|---|---|
| `DEVBOX_REPO_URL` | this repository over https |
| `VAULT_URL` | `https://vault.cloud.internetadventurer.com` (Vaultwarden) |
| `BOOTSTRAP_TARBALL_URL` | the core bootstrap's `v1` release tarball (and its published SHA-256) |
| `ORG_NAME`, `ORG_DOMAIN`, `INTERNAL_DOMAIN` | Internet Adventurer, internetadventurer.com, internal.internetadventurer.com |
| `DNS_PROVIDER` | `gcloud` |

## Standing up the organisation's own services

Internet Adventurer runs its own resolver, log collector and vault under `cloud.internetadventurer.com`, built with the core's templates:
`org/tofu/gcp-bootstrap` (state bucket, KMS, OIDC federation for CI), `org/tofu/vault-config`, `org/server/cloud-init.yaml.tpl` for the hosts,
`org/dns/unbound` for the resolver. Until they run, machines fall back to the public resolver (`org_dns.fallback`) and logs buffer locally (1 GB).
Their DNS records go in `ia/infra/dns/dnsconfig.js` (commented placeholders today).

## Infrastructure as code

Each stack in `ia/infra` keeps its state in the `internetadventurer-tofu-state` R2 bucket, encrypted on your machine before upload (OpenTofu
AES-GCM, enforced) with a passphrase from the vault. Credentials come from the vault item `internetadventurer infra` through `ia/.envrc`:
`CLOUDFLARE_API_TOKEN`, `VERCEL_API_TOKEN`, `GITHUB_TOKEN`, `TF_VAR_state_passphrase`, `TF_VAR_state_account_id`, `TF_VAR_account_id`,
`TF_VAR_team_id`, `TF_VAR_project_id`, `TF_VAR_app_repository`, `TF_VAR_owner`, `TF_VAR_core_repository` (optional), `GCP_PROJECT`.

```sh
cd ia && direnv allow                  # once, after reading .envrc
mise install
mise run plan storage                  # or vercel, github; review, then: tofu -chdir=infra/storage apply
mise run dns-preview                   # then: cd infra/dns && dnscontrol push
```

First run, once: create the state bucket (`npx wrangler r2 bucket create internetadventurer-tofu-state`). The main bucket, the Vercel project
and its apex domain already exist and are adopted by `imports.tf`; plan until the diff is empty before the first apply. Secrets are never
managed here (they would land in state): they are set in Vercel and GitHub from the vault, and the app's Admin › Operations names any that are
missing. DNS is additive (`NO_PURGE`) until the live zone has been reviewed.

## Keeping current

- **Core:** `ia-upstream` opens a pull request every Tuesday merging `upstream/main` (the generated docs are rebuilt in the same PR, because
  they include our files). Review what the core changed; our files never conflict.
- **Our tools and providers:** the core's weekly `lock` job covers mise; bump `ia/mise.toml` and the provider constraints in a PR.
- **When the core moves to Alyrova** (`alyrova/operations`, `alyrova/operations-bootstrap`): this repository keeps its name. Set
  `TF_VAR_core_repository=alyrova/operations` in the vault item and run `tofu apply` in `ia/infra/github` (it updates the `UPSTREAM_REPOSITORY`
  variable `ia-upstream` reads), point the local remote at it (`git remote set-url upstream https://github.com/alyrova/operations`), and
  update `BOOTSTRAP_TARBALL_URL` to the new bootstrap release. GitHub redirects the old URLs after a transfer, so nothing breaks in between.
- **Ideas for the core:** anything generic goes upstream as an option, never as a local patch.
