# Runbook

Symptom first, then the likely cause and the fix. Most fixes are one `ia` command (the app's operations CLI: `ia help`) or an Admin page.
For how things work, see [operations.md](operations.md).

## The site

| Symptom | Likely cause | Fix |
|---|---|---|
| Site slow or erroring | A dependency, or a bad deploy | `ia status`; Vercel › Logs (runtime errors first); roll back with `vercel rollback` or Vercel › Deployments |
| Banner: "offline mode" | Neon isn't answering | Nothing to do: reads come from the offline cache, writes resume when Neon is back. `ia offline`; Neon's status page |
| Bill rising | Bot traffic or a spike | `ia costs` shows which provider; the spike guard switches to low cost on its own; force it with `ia costs mode low`; block in Admin › Security |
| External testers can't sign in ("400 access_denied" in the logs) | Foursquare's third-party sign-in is for Enterprise customers only | Ask Foursquare to enable it for the app; the owner's own account always works |
| City lists or site matches never appear | Paid Places calls are off (the default) or this month's cap is spent | Admin › Data › Paid place data |

## Data and storage

| Symptom | Likely cause | Fix |
|---|---|---|
| Any data looks old | Its refresh hasn't run | `ia data` lists what's due or stale; `ia data refresh <id>` (starts `ia-places`, `ia-protomaps` or `ia-fsq-os` here) |
| Backups "already running" forever | A paused or stuck job holds the slot | Admin › Backups › Resume, or Stop (deletes its partial files) |
| Backup files without a manifest | A stopped or crashed run | Admin › Costs › Storage & budget › Unfinished backups |
| Objects still at old paths | The layout move hasn't finished | `ia storage`; `ia storage move step`; it continues every 30 minutes |
| Red "backups are publicly readable" in Storage layout | The tiles domain points at the bucket that holds backups | Move tiles to `internetadventurer-tiles` (`ops/infra/storage`), remove the domain from the main bucket |
| Protomaps map blank | No planet file yet, or `PMTILES_URL` wrong | `curl -r 0-99 -I https://internetadventurer.com/tiles/planet.pmtiles` should answer 206; run `ia-protomaps`; `PMTILES_URL=/tiles/planet.pmtiles` and redeploy |
| Admin › Security lists "blocked" CSP reports | A page loads from a host the policy doesn't allow | A new service needs its env variable set (the policy follows it on the next deploy); anything else is worth investigating |
| Admin › Security lists "would block" CSP reports | The stricter report-only policy found a host or an unsafe DOM write | Add the host to the strict list in the app's `server/security/csp.ts` if it's legitimate; enforce once the list stays empty |

## Scheduled jobs (this repository)

| Symptom | Likely cause | Fix |
|---|---|---|
| `ia-places` 401 | Wrong `CRON_SECRET` in this repository's Actions secrets | Copy it from the vault into Settings › Secrets |
| Nominatim 429 / blocked | Over one request a second, or no contact address | The job waits; set `NOMINATIM_EMAIL` |
| Wikidata requests fail | Querying through a proxy | Wikimedia blocks proxies; the app queries from its own servers |
| Open places API answers 404 "hasn't been imported yet" | `ia-fsq-os` hasn't run, or `places/fsq-os/latest.json` is missing | Run `ia-fsq-os` (Admin › Data › Import now); the app picks the release up within ten minutes |
| `ia-fsq-os` runs out of disk | The release grew past the runner's `/mnt` | Set `DUCKDB_MEMORY` lower and re-run, or run it on a Hetzner box with `WORK_DIR` on a big volume |
| `ia-protomaps` fails with parts left over | A failed multipart upload | The tiles bucket's lifecycle rule aborts parts after two days; re-run |
| Admin › Data "Refresh" can't start a job | The app's `GITHUB_TOKEN` lacks Actions: write on this repository | Give the fine-grained token access to this repository |

## Infrastructure

| Symptom | Likely cause | Fix |
|---|---|---|
| `tofu init` fails on the backend | The state bucket or its credentials | `TF_VAR_state_account_id` and the R2 keys from the vault (`direnv allow` in `ia/`) |
| `tofu plan` wants to replace an existing resource | It wasn't imported | Add or fix the block in `imports.tf`; plan until the diff is what you expect |
| "encryption ... enforced" errors | No passphrase in the environment | Unlock the vault (`export BW_SESSION=$(bw unlock --raw)`), re-enter `ia/` |
| `dnscontrol preview` wants to delete records | `NO_PURGE` was removed before the zone was fully declared | Put `NO_PURGE` back, declare the live records, then remove it |
| Site stops resolving right after a nameserver change | DNSSEC was still on at the old registrar (a DS record with no matching keys) | Remove the DS record at the registrar; see `docs/dns-migration.md` step 4 |
| Vercel says a domain is misconfigured after the move to Cloudflare | A record is proxied (orange cloud) | Set it to DNS only; the zone files never proxy |
| Mail to help@ bounces | Email Routing is off or a rule is missing in Cloudflare | Turn it on and recreate the rule (`docs/dns-migration.md` step 5) |
