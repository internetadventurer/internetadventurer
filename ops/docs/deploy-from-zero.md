# From zero to production

Accounts, domain, platforms and keys, in the order that works.

This guide starts with nothing: no accounts, no domain, no keys. It ends with internetadventurer.com live, signed in, backed
up and watched. Follow it top to bottom; each step only needs what the steps before it made. Where a name like
`internetadventurer.com` appears, use your own domain.

Like opening a restaurant: get the keys to the building first (accounts and domain), then connect the utilities (database,
storage, mail), then open the doors (the first deploy), then hire the extra staff (integrations).

**Time:** an afternoon for the required path (steps 1 to 11); another hour or two for every integration in step 12, mostly
waiting on app reviews and DNS. **Prices** below were checked on 18 November 2026; check them again before you pay.

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#EEEDFF", "primaryTextColor": "#0B0B1A", "primaryBorderColor": "#5B4BFF", "lineColor": "#5A5B70", "secondaryColor": "#E3F8F2", "tertiaryColor": "#F5F5FA", "fontFamily": "Inter, system-ui, sans-serif"}}}%%
flowchart LR
  A["1-2 Accounts plan<br/>vault, mailbox"] --> B["3 Domain<br/>Porkbun, Cloudflare"] --> C["4 GitHub<br/>repo"] --> D["5 Vercel<br/>project, Pro"]
  D --> E["6 Neon<br/>database"] --> F["7 Boot keys"] --> G["8 R2<br/>buckets"] --> H["9 Resend<br/>mail"] --> I["10 Foursquare<br/>sign-in"]
  I --> J["11 Deploy<br/>domain, admin setup"] --> K["12 Integrations"] --> L["13 Harden<br/>and verify"]
```

## What it costs to start

| Item | Plan | Price (Nov 2026) | Why this plan |
|---|---|---|---|
| Domain (.com) | Porkbun, with DNS on Cloudflare (free) | Porkbun's .com price, renewals included (check its price list) | an API dnscontrol can drive, free WHOIS privacy; Cloudflare keeps DNS and Email Routing |
| Hosting | Vercel **Pro** | $20 per seat a month, with $20 of usage included | the scheduler runs every 30 minutes; Hobby only allows once-a-day cron jobs and rejects the deploy |
| Database | Neon Free, through Vercel | $0 (1 GB storage and 100 compute-hours per project) | upgrade to Launch when storage or hours run short |
| Storage | Cloudflare R2 | $0 up to 10 GB, 1M writes and 10M reads a month; no egress fees | a payment method is needed to turn R2 on |
| Email | Resend Free | $0 (3,000 a month, at most 100 a day, one domain) | Pro ($20) once approvals and digests pass 100 a day |
| Queues | Vercel Queues (beta) | $0.60 per million operations | the sync runs on it; nothing to set up |
| AI drafts (optional) | Anthropic API | metered, capped by Admin › Settings › AI (default $20 a month) | off until you set the key |

So the floor is about **$21 a month plus the domain**. Admin › Costs tracks the rest against the budget you set in step 11.

## 1. Before you start

Set up the laptop first with [Your laptop from zero](laptop-from-zero.md) (macOS or Ubuntu). It ends with what this guide
assumes:

- the disk encrypted and the OS up to date;
- **Bitwarden** holding your passwords, passkeys, one-time codes and SSH key, with your own second factor on a hardware
  key;
- git signing your commits, the GitHub CLI signed in, and mise with Node at the latest LTS (26, the version Vercel runs);
- the repository's checks passing locally (`mise run check`).

Every key this guide creates is listed, with where it comes from, in [Environment](../../docs/environment.md#every-key).

## 2. Accounts and shared credentials

Every service in this guide is an account that outlives any one person's job, laptop or inbox. Set the ownership rules up
once, before the first signup, and everything after fits into them.

### The rules

1. **A role mailbox owns the platforms, people use them.** `platforms@internetadventurer.com` is the owner (and billing
   contact) of every vendor account. It isn't a person: it forwards to at least two people. People join each platform as
   **members with their own logins**, so their actions are logged as theirs and leaving takes one click.
2. **One plus-address per vendor.** Sign up as `platforms+vercel@internetadventurer.com`, `platforms+cloudflare@…`,
   `platforms+github@…` and so on. All of them land in the same inbox, a filter can sort them by tag, and a leaked address
   shows which vendor leaked it. Two cautions:
   - a few signup forms reject `+`; use a plain alias for those (`platforms-strava@…`, added as its own address in step 3);
   - some vendors, Cloudflare among them, treat `name+tag@` and `name@` as the same person, so you can't open a second
     account at the same vendor on another tag. That's fine here: you need one account per vendor.
3. **The vault holds what a person can't regenerate.** A Bitwarden organization, `Internet Adventurer`, with one
   collection, `Platforms`, shared with at least two admins (a Free organization covers two people when each has
   Premium; Teams covers more). For each role account it holds the login, the passkey or one-time-code seed (in the
   item's Authenticator key), and the recovery codes. Two people can then always get in, and nobody forwards a code by
   text.
4. **Keys go straight from the vendor into Vercel.** A key you can regenerate in the vendor's console (most of them) is
   never written down anywhere: you copy it from the vendor and paste it into Vercel as a Secret, which Vercel can't show
   again. The vault only keeps a key that must be in two places at once (`CRON_SECRET`, which the scheduled ops
   jobs also send) or that you can't get back.
5. **Least privilege, one key per job.** Each R2 token can see one bucket; each OAuth app has one callback; read-only
   tokens where read is enough. A leak then costs one key, not the site.
6. **Names in the repo, values never.** [Environment](../../docs/environment.md#every-key) is the inventory, generated from the code:
   every name, what it's for, where it comes from and how to create it. Whether each one is set is live in Admin ›
   Settings. No value ever goes in git, an issue, a chat or a log.
7. **Rotate on schedule and on departure.** Yearly for API keys, at once when an admin leaves or a key may have leaked.
   [Rotating keys](#rotating-keys) lists what each change costs.

### The account plan

Fill this in as you go (in the `Platforms` collection, not in git). The "signs up as" column is the role address for that vendor.

| Vendor | Signs up as | Holds | People join as | Second factor on the role account |
|---|---|---|---|---|
| Porkbun | `platforms+porkbun@` | the domain registration and its API key | nobody: only the role account | passkey in the vault |
| Cloudflare | `platforms+cloudflare@` | DNS, mail routing, R2 | members (Administrator, or DNS and R2 roles only) | passkey in the vault |
| GitHub | personal accounts own the org; `platforms+github@` is a machine account | the organization and repository; the backup token | organization owners (at least two) | passkey in the vault |
| Vercel | `platforms+vercel@` | the team, project, env, billing; Neon and Resend through the Marketplace | team members (each a paid seat on Pro) | passkey in the vault |
| Foursquare | `platforms+foursquare@` | the developer project and its OAuth app | project members | one-time code in the vault |
| Google Cloud | `platforms+google@` (a Google account on your own address) | the project, OAuth client and Places key | project IAM (Editor or narrower) | passkey in the vault |
| Anthropic | `platforms+anthropic@` | the Console organization and its spend limit | organization members | passkey in the vault |
| OpenStreetMap, Wikimedia, Strava | `platforms+osm@`, `platforms+wikimedia@`, `platforms-strava@` | each OAuth app (these vendors tie an app to a user account) | nobody: only the role account | one-time code in the vault where offered |
| Mapbox, Firecrawl, NPS, OpenTripMap | `platforms+mapbox@` and so on | one API key each | members where offered | one-time code in the vault |

**Solo for now?** It still pays to sign up as the role address: when a second person joins, you invite them instead of
handing over your own login. On Vercel Pro each member is a seat, so a solo operator can work as the role account (its
passkey lives in the vault) and add a personal seat later.

**Marketplace integrations mean fewer accounts.** Neon and Resend installed from the Vercel Marketplace are billed through
Vercel and opened from the project's Storage and Integrations tabs. There's no separate login to secure or hand over.

## 3. The domain, DNS and the role mailbox (Porkbun and Cloudflare)

There's a chicken-and-egg problem here: `platforms@` can't receive mail until the domain exists, and the domain needs a
Cloudflare account. So the Cloudflare account starts on an address you already have, and moves to the role address at the
end of this step.

1. Create a Cloudflare account with an existing mailbox. Add a passkey.
2. **Register the domain at Porkbun** (porkbun.com): buy `internetadventurer.com`, turn on **auto-renew** and **API
   access** for the domain, and keep WHOIS privacy on. In Cloudflare, **Add a domain** on the Free plan and copy its two
   nameservers into Porkbun (**Domain › Authoritative nameservers**). Add a payment method in Cloudflare under **Billing**
   (R2 needs one later). An existing domain moves the same way: [dns-migration.md](dns-migration.md).
3. **DNS › Settings** in Cloudflare: enable **DNSSEC**, then add the DS record it shows at Porkbun (**Domain › DNSSEC**).
   Keep every record **DNS only** (grey cloud): Vercel serves the site and issues its certificates. Records are code in
   `ops/infra/dns` (dnscontrol), not edits in the dashboard.
4. **Email › Email Routing**: enable it (Cloudflare adds its MX and SPF records), then:
   - add the destination inboxes of at least two people, and verify each one;
   - create the custom address `platforms@internetadventurer.com`, routed to them;
   - **Settings**: turn on **Subaddressing**, so `platforms+anything@` reaches `platforms@`;
   - add `privacy@`, `help@` and any plain aliases (like `platforms-strava@`) the same way.
5. Send a test to `platforms+test@internetadventurer.com` and check that both people get it.
6. **Manage account › Members**: invite each person with their own email. Then change the account's own login email to
   `platforms+cloudflare@internetadventurer.com` (**My Profile › Email**), and put its login, passkey and recovery codes
   in the `Platforms` collection.

## 4. The code (GitHub)

1. Each admin uses their personal GitHub account with a passkey. Create the organization (say, `internetadventurer`) with
   **two owners**, and require two-factor authentication for members (**Settings › Authentication security**).
2. Create the **machine account** `platforms+github@internetadventurer.com` (GitHub allows one per purpose). Add it to the
   organization as a member. It owns the fine-grained tokens the site uses, so they keep working when a person leaves.
3. Create a **private** repository and push the code to it. Protect `main` (no force pushes or deletions; the `github`
   stack in `ops/infra/github` does it).
4. The gate is `mise run check` on your machine ([Development](../../docs/development.md)): types, knip, the builds, the docs,
   vitest, the browser suite and the ops checks. `.githooks/pre-push` (set by `mise run setup`) refuses a push to `main`
   that hasn't passed it. There is no CI workflow: GitHub Actions is paused (billing), and the gate runs locally.

## 5. Hosting (Vercel)

1. Sign up at vercel.com as `platforms+vercel@internetadventurer.com` and add a passkey. Create a **team** (say, `Internet
   Adventurer`) and upgrade it to **Pro**: `vercel.json` schedules the scheduler every 30 minutes, which Hobby rejects at
   deploy time.
2. **Settings › Members**: invite each admin.
3. In the team's settings, turn on the policy that **enforces sensitive (Secret) environment variables**, so every
   Production and Preview value is write-only: nobody, including you, can read a key back out of Vercel.
4. **Add New › Project**: import the GitHub repository (install Vercel's GitHub app on the organization, for that one
   repository only). Set **Root Directory** to `apps/site` and leave "Include files outside the root directory" on (the
   install runs from the repository root, where the workspace and lockfile are). Keep the other defaults:
   `apps/site/vercel.json` sets the build, install, output folder, functions, cron jobs and the region (`iad1`,
   Washington DC). Pushes to `main` then deploy production on their own. **The first build fails at `pnpm run db:migrate`.** That's expected: there's no
   database yet.
5. On your computer, link the checkout to the project (`vercel link`), so the commands below know where to write.

## 6. The database (Neon, through Vercel)

1. In the project, **Storage › Create Database › Neon**. Choose **AWS us-east-1 (N. Virginia)**, next to the `iad1`
   functions. Connect it to the project for **Production** and **Preview**. The integration sets `DATABASE_URL` (pooled,
   for the site) and `DATABASE_URL_UNPOOLED` (direct, for migrations), plus some `PG*`/`POSTGRES_*` names the site ignores.
2. **Keep previews off the production data.** Preview builds run migrations too. If the integration offers a database
   branch per preview, turn it on. If it doesn't, create a branch named `preview` in Neon and set Preview's `DATABASE_URL`
   and `DATABASE_URL_UNPOOLED` to that branch.
3. Nothing else to do here: the first migration creates the `ia_member` role, the tables and their row-level security.

## 7. Boot settings and the first secrets

Four values the site needs to start. Pipe them in, so the secrets never appear on screen or in your shell history:

```sh
for env in production preview; do
  openssl rand -base64 32 | vercel env add BETTER_AUTH_SECRET $env --type secret
  openssl rand -base64 32 | vercel env add CRON_SECRET $env --type secret
done
printf 'https://internetadventurer.com' | vercel env add BETTER_AUTH_URL production --type secret
printf 'platforms@internetadventurer.com' | vercel env add OWNER_EMAIL production --type secret
```

- `BETTER_AUTH_SECRET` signs sessions and seals members' federation keys. Changing it signs everyone out and gives members
  new federation keys, so set it once.
- `CRON_SECRET` is the scheduler's password. Vercel Cron sends it. Copy it into the vault too, because the data jobs in
  `ops/jobs/` send it as well. It's the one secret that lives in two places.
- `OWNER_EMAIL` names the administrator. The **first account to sign in** becomes the administrator anyway; this names who
  else may be one.
- Preview's `BETTER_AUTH_URL` is left unset on purpose: previews use their own deployment address.
- The two boot settings are stored as Secrets too, because the team policy from step 5 makes every Production value one.
  [Environment](../../docs/environment.md) still lists them by name, which is all anyone needs to see.

## 8. Storage and backups (Cloudflare R2)

1. In Cloudflare, **R2 › Overview**: enable R2 (Cloudflare asks for the payment method from step 3 even within the free
   tier).
2. Create two buckets, both with location hint **Eastern North America**:
   - `internetadventurer`, the primary: media, caches, map tiles, recent backups;
   - `internetadventurer-backup`, only for monthly and yearly backups. Keeping these in a separate bucket with its own key
     means a leaked primary key can't delete them.
3. **R2 › Manage API tokens › Create Account API token**, twice. Each gets **Object Read & Write** on **one** bucket only.
   Paste each pair straight into Vercel, without saving it anywhere else:

   ```sh
   vercel env add S3_ACCESS_KEY_ID production --type secret         # token for internetadventurer
   vercel env add S3_SECRET_ACCESS_KEY production --type secret
   vercel env add BACKUP_S3_ACCESS_KEY_ID production --type secret  # token for internetadventurer-backup
   vercel env add BACKUP_S3_SECRET_ACCESS_KEY production --type secret
   ```

4. Note your Cloudflare **account ID** (on the R2 overview page). The bucket names and the account ID go in the admin
   (step 11), not the environment.

## 9. Email (Resend, through Vercel)

1. In the project, **Integrations › Browse Marketplace › Resend**, install it for the project. It creates the Resend
   account (billed through Vercel) and sets `RESEND_API_KEY` and `RESEND_EMAIL_DOMAIN`. Leave `RESEND_EMAIL_DOMAIN` to the
   integration: the site copies it into Settings › Email once and then ignores it.
2. In Resend, **Domains › Add domain**: `internetadventurer.com`. Add the records it shows (DKIM, and the SPF and MX for
   its bounce subdomain) in Cloudflare DNS, then **Verify**. These records sit beside Email Routing's: Resend sends,
   Cloudflare receives.
3. Add a DMARC record in Cloudflare: `TXT _dmarc` = `v=DMARC1; p=none; rua=mailto:platforms+dmarc@internetadventurer.com`.
   Once reports show only Resend and Cloudflare sending as you, tighten it to `p=quarantine`.
4. The site sends from `help@internetadventurer.com` unless you choose another sender in Settings › Email. Replies go to
   the sender unless you set a reply-to, and the contact page's messages go to `help@` unless you set another address
   there; make each an Email Routing address.

## 10. Sign-in (Foursquare)

Members sign in with Foursquare, and their history comes from it, so the site can't open its doors without it.

1. Sign in at [foursquare.com/developers](https://foursquare.com/developers/home) as `platforms+foursquare@…`. Create a
   project; its **Project Settings › OAuth Authentication** holds the client ID and secret.
2. Register the **redirect URI** exactly: `https://internetadventurer.com/api/v1/integrations/swarm/callback`.
3. For real-time check-ins, turn on pushes where the console offers them, with the **push URL**
   `https://internetadventurer.com/api/v1/integrations/swarm/webhook`, and copy the push secret.
4. Paste the values into Vercel: `FOURSQUARE_CLIENT_ID`, `FOURSQUARE_CLIENT_SECRET` and `FOURSQUARE_WEBHOOK_SECRET`.
   Paste `FOURSQUARE_PLACES_API_KEY` too if you'll use the paid Places API. Paid calls stay off until Admin › Data › Paid
   APIs allows them.
5. Invite the other admins to the developer project as members.

## 11. First deploy, the domain and Admin › Setup

1. **Deploy:** Deployments › the failed build › **Redeploy**, or push to `main`. The build installs, runs the migrations,
   builds the web app and takes the first snapshot. It should finish green.
2. **Attach the domain:** project **Settings › Domains**: add `internetadventurer.com`, and `www.internetadventurer.com`
   redirecting to it. Vercel shows the records to create. Add exactly those in Cloudflare DNS (current projects get a
   CNAME to a `…vercel-dns-0xx.com` target; Cloudflare flattens a CNAME at the apex). Set each one to **DNS only** (the
   grey cloud): Cloudflare's proxy in front of Vercel blocks verification and the certificate. Vercel issues the
   certificate once the records propagate, usually within minutes.
3. **Check health:** `https://internetadventurer.com/api/v1/health` answers once the function and the database are up.
   (`/healthz`, for the process alone, exists only on the self-hosted server.)
4. **Become the administrator:** sign in with Foursquare. The first account to sign in is the administrator.
5. **Admin › Setup** walks through what's left and shows exactly what's missing for each item:
   - **Site and sign-in sessions**, **Foursquare sign-in**, **Scheduler** and **Email**: already done by steps 7, 9 and 10.
   - **Storage**: Admin › Backups › Storage, choose R2. Enter the account ID and the two bucket names. The next scheduler
     run checks the backup bucket.
   - **Budget**: Admin › Costs, confirm the monthly budget and the low-cost threshold (defaults $50 and $35).
   - Then **Finish setup**. The checklist stays afterwards as a health check.
6. **Take a backup now:** Admin › Backups › Back up now (data and app). Check that it appears with a row count.

The site is live. Everything after this point adds features; none of it blocks the launch.

## 12. Every integration, in order

Each one is off until its key is set; Admin › Settings lists every key by name as set or missing. The site's callback
addresses are exact: register them as written, with your domain. For each, sign up as the role address in the account plan,
put the account's login in the vault, and paste the keys straight into Vercel (Production, plus Preview only where noted).

| # | Integration | Register at | Settings to use there | Environment names |
|---|---|---|---|---|
| 12.1 | Google Drive export | Google Cloud console: create project `internetadventurer`, **OAuth consent screen** (external, app name and the privacy policy URL), then **Credentials › OAuth client ID › Web application** | Authorized JavaScript origin `https://internetadventurer.com` (no redirect URI: the site uses Google's token client) | `GOOGLE_CLIENT_ID` |
| 12.2 | Google place matching | same project: enable **Places API (New)**, **Credentials › API key** | restrict the key to Places API (New) only | `GOOGLE_PLACES_API_KEY` (paid calls stay off until Admin › Data › Paid APIs) |
| 12.3 | Mapbox styles and search (optional; maps default to OpenFreeMap with no key) | console.mapbox.com › Access tokens | public `pk.` token with URL restriction `https://internetadventurer.com`; a secret token for server search | `MAPBOX_PUBLIC_TOKEN`, `MAPBOX_SECRET_TOKEN` |
| 12.4 | National Park Service data (not used yet: nothing reads this key until the integration is built) | nps.gov developer: get an API key (email only) | none | `NPS_API_KEY` |
| 12.5 | OpenTripMap attractions (not used yet, as above) | dev.opentripmap.com: account, key on your profile | none | `OPENTRIPMAP_API_KEY` |
| 12.6 | Weekly web research | firecrawl.dev › API keys | none | `FIRECRAWL_API_KEY` |
| 12.7 | OpenStreetMap contributors | openstreetmap.org › My Settings › OAuth 2 applications, as the role OSM account | confidential app, scope `read_prefs`, redirect `https://internetadventurer.com/api/authentication/callback/openstreetmap` | `OSM_CLIENT_ID`, `OSM_CLIENT_SECRET` |
| 12.8 | Wikimedia contributors | meta.wikimedia.org › Special:OAuthConsumerRegistration › propose OAuth 2.0, as the role Wikimedia account | confidential client, "User identity verification only", callback `https://internetadventurer.com/api/authentication/callback/wikimedia` (a steward approves it, which can take days) | `WIKIMEDIA_CLIENT_ID`, `WIKIMEDIA_CLIENT_SECRET` |
| 12.9 | Strava activities | strava.com › Settings › My API Application, as the role Strava account | callback domain `internetadventurer.com`; the site asks for `read,activity:read_all` at linking | `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` |
| 12.10 | AI trip drafts | console.anthropic.com: create the organization, set a **monthly spend limit** to match Admin › Settings › AI, then **API keys** | a key in a workspace named `production` | `ANTHROPIC_API_KEY` (Production only) |
| 12.11 | Builds, domains and spend in Admin | Vercel › Account › Tokens, as the role account | scoped to the team, read-only | `VERCEL_API_TOKEN` |
| 12.12 | Removing old deployments | Vercel › Tokens | scoped to the team, full access (it deletes), 1-year expiry | `VERCEL_CLEANUP_TOKEN` |
| 12.13 | Source in backups, starting data jobs | GitHub, signed in as the machine account › fine-grained token | this repository only: Contents read, Actions write; 1-year expiry | `GITHUB_TOKEN` |
| 12.14 | Removing old database branches | Neon console (open it from Vercel › Storage) › API keys | a project-scoped key where offered; the integration already set `NEON_PROJECT_ID` | `NEON_API_KEY` (Production and Preview) |
| 12.15 | The street lookup's police agency (optional) | api.data.gov › Sign up (free, email only) | none | `DATA_GOV_API_KEY` (Production and Preview) |

After the keys are in, redeploy (`vercel --prod` or push to `main`): new environment values reach only new deployments.

Then the in-app settings that go with them:

- **Map tiles of your own (optional):** upload a Protomaps `planet.pmtiles` to the primary bucket's `tiles/` folder (the
  tiles job does this monthly in Vercel Sandbox once its switch is on; or run `bash ops/jobs/protomaps-to-r2.sh` by hand), then set Admin › Settings › Map › Protomaps tiles to
  `/tiles/planet.pmtiles`.
- **Paid APIs:** Admin › Data › Paid APIs, one switch per provider, with daily caps.
- **Cost mode:** Admin › Costs decides when paid extras (AI drafts, paid place calls) switch off as the month's spend
  nears the budget.
- **Sources:** Admin › Sources sets each restricted source's level (link, show or store, or off); they start as links.

## 13. Harden and verify

**Lock the doors:**

- Vercel › **Deployment Protection**: Standard Protection on previews (only team members can open them).
- Vercel › **Spend Management**: a monthly limit with alerts at 50%, 75% and 100%, and pause on limit if you'd rather go
  dark than overspend.
- Vercel › **Firewall**: keep the managed rules on. Add a rate-limit rule on `/api/` if traffic ever needs it (the site
  also limits itself: Admin › Security).
- Neon, Resend and Anthropic: set each one's own usage alerts or caps too, so no single bill can surprise you.
- Porkbun: registrar lock on, auto-renew on, a passkey, and a renewal reminder to the role mailbox. Cloudflare: DNSSEC on, every record DNS only.

**Prove it works.** Run every check once, the restore first:

| Check | How | Expect |
|---|---|---|
| Backup and restore | before anyone else joins (there's nothing to lose yet): Admin › Backups › Back up now, then **Restore** that backup on production | you stay signed in, the restore finishes, and the row counts match the backup's manifest |
| Sign-in | a second person signs up with Foursquare | Admin › Members shows them waiting; approving sends them a mail |
| Sync | the second member's history | arrives within minutes (Vercel Queues `sync-member`) |
| Scheduler | Admin › Overview after an hour | the scheduler's last run is under 30 minutes old |
| Points compaction | the next day, after 04:17 UTC | last night's points compacted to monthly files in R2 |
| Mail | the approval mail from the sign-in check | arrives, and its headers show SPF, DKIM and DMARC passing |
| Long-term backup | Admin › Backups › Storage | the backup bucket check is green |
| Security headers | the browser's devtools, or securityheaders.com | the CSP, HSTS and the rest from `vercel.json` |
| Errors | Vercel › Logs, errors only | nothing after a full click-through |

Run the local gate on every change before it ships ([Development](../../docs/development.md)); production only gets green code.

## Rotating keys

| Key | How | What it costs |
|---|---|---|
| `BETTER_AUTH_SECRET` | new random value, redeploy | everyone signs in again; members get new federation keys automatically |
| `CRON_SECRET` | new value in Vercel and in the ops folder's secrets, redeploy | nothing, if both change together |
| OAuth client secrets | reset in the vendor console, paste, redeploy | nothing; members stay linked |
| R2 tokens | create the new token, paste, redeploy, then delete the old one | nothing |
| API keys | create a new key, paste, redeploy, then revoke the old one | nothing |
| Role-account passwords and passkeys | change them in the vendor, then update the vault | nothing |

**When an admin leaves:** remove them from Cloudflare, GitHub, Vercel and each vendor project, and from the vault. Rotate
every key they could have copied (with Secret-type environment variables, that's only what's also in the vault) and the
role accounts' passwords. Then check the role mailbox's destinations in Email Routing.

## If you want a different provider

The guide follows today's stack, which the code expects without changes. These swaps are possible:

| Instead of | You could use | What changes |
|---|---|---|
| Neon | any PostgreSQL 16 or later that lets the migration create a role (Supabase, RDS, CloudNativePG) | only `DATABASE_URL` and `DATABASE_URL_UNPOOLED`; Neon's branches for previews are the main loss |
| Cloudflare R2 | any S3-compatible store (AWS S3, Backblaze B2, MinIO) | Admin › Backups › Storage takes a provider and endpoint; the same key names; egress may cost money |
| Resend | Postmark, Amazon SES | code: `server/features/mailer.ts` calls Resend's library |
| Porkbun | Cloudflare Registrar, or any registrar | point its nameservers at Cloudflare to keep the DNS and Email Routing steps as written |
| Vercel | your own Kubernetes cluster | [Self-hosting](self-hosting.md): the same `vercel.json`, a container, a CronJob and a database queue |
