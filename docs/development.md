<img src="assets/banner-development.svg" alt="Development: From a fresh clone to a running site, and how to change it well." width="100%" />

Everything you need to work on Internet Adventurer: setting up a machine, the local services, how the code is laid out,
the conventions the build enforces, and where to make each kind of change.

## From zero

Pick one; each ends with the doctor (`mise run doctor`), which lists anything still missing and the command that
fixes it, and is safe to run any time something seems off.

| Way in | Needs | Then |
|---|---|---|
| [The dev container](#the-dev-container) | Docker, and VS Code, Cursor or Codespaces | **Reopen in Container**: everything installed, services running beside you |
| [Your own machine](../README.md#your-own-machine) | macOS 15+ or Ubuntu 24.04+ | `mise run setup` (from nothing: `gh repo clone internetadventurer/internetadventurer && cd internetadventurer && mise run setup`) |
| [The demo](#the-demo) | either of the above | `mise run demo`: the whole site with a demo member, offline |

Starting from a brand-new laptop? [Your laptop from zero](../ops/docs/laptop-from-zero.md) locks it down first and ends
here; [A new developer from zero](../ops/docs/developer-from-zero.md) covers access and accounts.

Setup leaves you with the toolchain from `mise.toml`, every package, Postgres and an S3 store in containers, a migrated
database and a `.env` with fresh secrets. To sign in with your own history, add your Foursquare app's id and secret
to `.env`, then:

```sh
mise run dev     # http://localhost:8000
```

Create an account with your email: the first account becomes the administrator, and **Admin › Setup** shows what's
left to configure. `mise run dev` runs Vite on `:8000` with hot reload and the API on `:8001` behind it; background
work (the sync queue) runs in the same process.

### The dev container

[`.devcontainer/`](../.devcontainer) adds a workspace container to [`compose.yaml`](../apps/site/compose.yaml): Postgres, the S3
store and its buckets start beside it, the database and storage addresses point at them (`db:5432`, `storage:9000`),
and [`post-create.sh`](../.devcontainer/post-create.sh) installs mise, runs `apps/site/scripts/setup.sh --no-system
--no-services` and the doctor. Ports 8000 (the site), 8090 (the demo) and 9001 (the S3 console) are forwarded. It
works the same in GitHub Codespaces. The client libraries' Go, PHP and Ruby toolchains aren't in it; `mise run
sdk:test` skips what's missing.

### The demo

`mise run demo` ([`scripts/demo.ts`](../apps/site/scripts/demo.ts)) runs the app exactly as the browser tests do
([`e2e/server.ts`](../apps/site/e2e/server.ts)): a stand-in Foursquare and stand-ins for every open-data service, mail caught in
`/_fake/outbox`, background work in-process, and a fresh `ia_demo` database each start, on
[http://localhost:8090](http://localhost:8090). Sign in with Foursquare and you're Dana Owner, the administrator, with
about 600 check-ins across Europe and Japan that sync in under a minute. Use it to see every page with real-looking
data, to try a change against a full history, or to show the site with no accounts and no network.

### Every task

`mise tasks` lists them with what each does; every doc uses these names.

| Task | What it does |
|---|---|
| `setup` · `doctor` | from a fresh clone to ready · what's missing and the fix |
| `demo` · `dev` | the site with a demo member, offline (:8090) · the site with hot reload (:8000) |
| `services` | Postgres and the S3 store in containers |
| `test` · `build` · `e2e` · `check` | server tests · the web build · browser tests (after `build`) · every gate, in order |
| `db:generate -- --name <what>` · `db:migrate` | a migration from `server/db/schema.ts` · apply them |
| `sdk` · `sdk:test` · `sdk:release -- <version>` | regenerate the client libraries · test each in its language · version and build them ([Client libraries](sdks.md)) |
| `opendata:pull` | bring in the open data release from a checkout of internetadventurer/data beside this one ([Open place research](open-data.md)) |
| `mobile` | the phone app's dev server ([The phone app](mobile.md)) |
| `docs` | banners, the environment list, every link checked |
| `ia -- <command>` | the operations CLI (`ia help`) |
| `ops:check` · `ops:plan <stack>` | the ops layer's checks · plan one OpenTofu stack ([ops/](../ops/README.md)) |

### Local services, in containers

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#e6f3fc", "primaryTextColor": "#0d1321", "primaryBorderColor": "#155e95", "lineColor": "#4a5262", "secondaryColor": "#e9f6ee", "tertiaryColor": "#f6f8fb", "fontFamily": "Atkinson Hyperlegible Next, system-ui, sans-serif"}}}%%
flowchart LR
  subgraph host["Your machine"]
    DEV["mise run dev<br/>:8000 web · :8001 API"]
    T["mise run test · mise run e2e"]
  end
  subgraph compose["scripts/compose (Podman)"]
    DB[("Postgres 18<br/>:5433 · ia_dev")]
    S3[("MinIO S3<br/>:9000 · console :9001<br/>internetadventurer<br/>internetadventurer-backup")]
    APP["app (profile)<br/>production image · :3000"]
  end
  DEV --> DB & S3
  T --> DB
  APP --> DB & S3
```

| Service | Address | Notes |
|---|---|---|
| Postgres 18 | `postgresql://postgres@127.0.0.1:5433/ia_dev` | the tests create `ia_test…` and `ia_e2e` beside it |
| MinIO (S3) | `http://127.0.0.1:9000`, console `http://127.0.0.1:9001` (`ia-local` / `ia-local-secret`) | both buckets; the first run copies the endpoint into Admin › Backups › Storage |
| The app (optional) | `http://localhost:3000` | `scripts/compose --profile app up --build`: the production image, migrations first |

Ports clash with something else? Set `IA_DB_PORT`, `IA_S3_PORT`, `IA_S3_CONSOLE_PORT` or `IA_APP_PORT` before
`scripts/compose up` (and setup). `scripts/compose down -v` starts clean.

## The code

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#e6f3fc", "primaryTextColor": "#0d1321", "primaryBorderColor": "#155e95", "lineColor": "#4a5262", "secondaryColor": "#e9f6ee", "tertiaryColor": "#f6f8fb", "fontFamily": "Atkinson Hyperlegible Next, system-ui, sans-serif"}}}%%
flowchart TB
  R["web/src/routes · one page each"] --> L["web/src/lib/api.ts · get · post · errText"]
  L -->|HTTP| A["server/app.ts · middleware"]
  A --> RT["server/routes · thin handlers"]
  RT --> FE["server/features · the logic"]
  FE --> DB["server/db · Drizzle · withMember()"]
  FE --> ST["features/storage.ts · two buckets"]
  FE --> CF["server/config.ts · settings"]
  SY["server/sync · the Foursquare engine"] --> DB
```

- **Pages** (`web/src/routes/`) read data with `get()` and TanStack Query. Navigation is data:
  `web/src/lib/hubs.ts` drives the sidebar, the phone tab bar and search; `web/src/lib/admin-nav.ts` the admin's
  sections.
- **Handlers** (`server/routes/`) only parse and answer; the logic lives in **features** (`server/features/`), one
  module per area.
- **Member data** is read and written through `withMember(uid, tx => …)`, which sets the `ia_member` role and
  `app.user_id` for the transaction, so row-level security shows only that member's rows. Shared tables use `db()`.
- **Settings** come from `setting("key")` (`server/config.ts`); keys from `key("NAME")` or `env("NAME")`
  (`server/env.ts`).

## Conventions the build enforces

| Rule | Why | Enforced by |
|---|---|---|
| No unused imports, variables, files, exports or dependencies | dead code can't pile up | `noUnusedLocals`, knip |
| Every error says what broke and what to do | people can act on it | `server/errors.ts`; the UI shows `errText(e)` |
| Keys only in the environment; everything else is a setting | one place for each kind of value | the registry in `server/config.ts`; tests |
| Member tables have forced row-level security | a bug can't read someone else's rows | migrations; `tests/` |
| Paid APIs go through a gate (switch off by default, cap, fetch once, store) | a spike can't kill the budget | `features/paidplaces.ts` (Foursquare), `reservePaid()` in `features/gmaps.ts` (Google), the cost guard |
| Outside links open in a new tab and say so | consistent, accessible | `External` in `web/src/components/Links.tsx` |
| Every doc starts with its banner; relative links resolve; diagrams use the shared palette | the docs stay whole and look like the site | `scripts/docs.ts --check`, `tests/docs.test.ts` |
| Colours come from the design system's tokens, never a page's own hex or Tailwind palette; text on a status fill is `primary-foreground` | the site, docs and admin look like one product and pass contrast in both themes | review; [Design system](design-system.md) |
| A fix to a dependency is a patch file, not an edit in `node_modules` | it survives every install, Vercel's included | `patches/`, applied by pnpm (`patchedDependencies` in `pnpm-workspace.yaml`); none today, see [Patched dependencies](#patched-dependencies) |

## Where to change things

<details>
<summary><b>An external API operation</b></summary>

Write the function in `server/features/extapi.ts` or `extapi2.ts` (check the scope with `need()`, read through the
member's RLS with `withMember`), add the operation to `OPS` in `server/features/extapi-spec.ts` with its parameters
and an example (that one entry makes the route, the OpenAPI document, the reference page, the MCP tool and the
Postman request), a new scope to `SCOPES`, `SCOPE_HELP` and the consent screen's `HELP`, then regenerate the client
libraries with `mise run sdk` ([Client libraries](sdks.md)) and add a test to `tests/platform-v2.test.ts`.
</details>

<details>
<summary><b>A researched fact, a criterion, a profile or an authority</b></summary>

They live in the data repository (internetadventurer/data), not here. Check it out beside this one (as `../data` or
`../internetadventurer-data`), add them there following its CONTRIBUTING.md, run `uv run ia-data build`, then
`mise run opendata:pull` here and commit `server/data/opendata.json.gz` and `server/data/manifest.json`. The next
deploy syncs them into claims; [Open place research](open-data.md) explains where each part shows.
</details>

<details>
<summary><b>A page or a hub</b></summary>

Add the route in `web/src/router.tsx` (lazy, with `page(() => import(...))`), the file in `web/src/routes/`, and the
entry in `web/src/lib/hubs.ts` so it appears in the sidebar, the tab bar, search and the "More in …" strip. Public
pages also go in `PUBLIC_PATHS` in `web/src/components/Layout.tsx`, and their API paths in `PUBLIC_API` in
`server/app.ts`.
</details>

<details>
<summary><b>An API endpoint</b></summary>

A handler in `server/routes/` calling a function in `server/features/`. Throw an error with a `status` (and a
`hint` when there's something to do) for anything the caller got wrong: `server/errors.ts` turns it into a problem
response with a reference. Admin endpoints live under `/api/v1/admin/` and are refused to non-administrators.
</details>

<details>
<summary><b>A table</b></summary>

Edit `server/db/schema.ts`, then `mise run db:generate -- --name <what>`. Member tables need row-level security (copy
an existing one); shared tables that member sync steps write need grants for `ia_member` (`--custom` for SQL).
Migrations start from `drizzle/0000_baseline.sql`; never edit one that has shipped.
</details>

<details>
<summary><b>A setting</b></summary>

Add it to `SETTINGS` in `server/config.ts` (key, group, label, help, type, default, limits). It appears in
Admin › Settings with validation; read it with `setting("group.name")`. Settings are never read from the
environment; tests point them at fakes with `override()` (see `tests/setup.ts`).
</details>

<details>
<summary><b>A key (secret, token, client id)</b></summary>

Add it to `ENVIRONMENT` in `server/config.ts`, the one canonical list: name, kind, what for, where it comes from, the
page that creates it, and its step in [From zero to production](../ops/docs/deploy-from-zero.md). Then run `mise run docs`:
[environment.md](environment.md#every-key) and Admin › Settings both come from that list, and `tests/env.test.ts` fails if
the code reads a name that isn't declared, or the doc is stale. A name that isn't a key (set by the platform, an
integration, the tests or the CLI) goes in `RUNTIME_ENV` beside it. Name keys `<SERVICE>_<THING>`. Renaming one: set the
new name in Vercel, deploy, then delete the old name (only current names are read).
</details>

<details>
<summary><b>An admin section or panel</b></summary>

Sections are listed once in `web/src/lib/admin-nav.ts` (group, label, icon, what it's for): the sidebar sub-menu, the
phone tabs and the page header follow. Panels live in `web/src/routes/Admin.tsx`; link to the site with `Link` and to
providers with `External` and `PARTIES` (`web/src/lib/links.ts`).
</details>

<details>
<summary><b>Content an administrator can change (pages, emails, public files, images, data files)</b></summary>

Each is an item in `ITEMS` in `server/features/content.ts` (kind, label, the default file, where it's served, its
check). The file in the repository stays the default: editing `web/public/llms.txt` or `server/data/rankings.json`
changes what the site uses only while no override is set in Admin › Content (the item there says which). Read content
with `content.text(key)` (or `content.image(key)`), never with `readFileSync`, so an override applies. A new file in
`web/public/` that should be overridable also needs its path in `SERVED_BY_API` (`web/vite.config.ts`), in `FILES`
(`server/routes/content.ts`), and in `vercel.json` (the rewrite and the function's `includeFiles`). A new email is a
template in `server/features/email-templates.ts` with its placeholders; mark the ones it can't work without as required.
A page becomes editable by wrapping its content in `<Overridable page="key">`.
</details>

<details>
<summary><b>Costs and modes</b></summary>

`server/features/costs.ts` meters requests and CPU, prices the month, and picks normal, low-cost or minimal mode; a
feature reads `effectsNow()` to scale itself down. The cost models live in [`ops/docs/models/`](../ops/docs/models).
</details>

## Tests

Everything runs against a real Postgres and fakes for Foursquare, S3, mail and the open-data services
(`tests/fake-foursquare.ts`), so the suites are fast and need no network.

```sh
mise run test                              # Vitest: features, scenarios, security, settings, storage, docs, layout
mise run build && mise run e2e             # Playwright: every journey, through server/node.ts like a container
mise run sdk:test                          # each client library's own tests, in its language
BASE_URL=https://internetadventurer.com pnpm e2e e2e/smoke.spec.ts          # from apps/site: read-only production smoke
pnpm --filter @internetadventurer/site exec tsx scripts/check-links.ts   # outside links (needs the internet)
```

`TEST_DATABASE_URL` and `E2E_DATABASE_URL` pick the test databases (default `…@localhost:5433/…`, the compose
Postgres). Tests change settings through the admin API or `override()` from `server/config.ts`, never by setting
environment variables after start-up.

## Shipping

```sh
mise run check   # types, unused code, builds, docs, server and browser tests, then the ops checks (Turborepo skips what hasn't changed)
ia deploy        # ia check (the same, without the ops checks), then push main (Vercel deploys it)
```

There is no CI: GitHub Actions is paused (billing), and the gate runs on your machine. Run `mise run check` before every
push to `main`, which deploys production; `.githooks/pre-push` (set by `mise run setup`) refuses a push it hasn't passed.

`mise run check` records the exact tree it passed on (`.claude/hooks/checked-tree.mjs`). When Claude Code works in this
repository, a hook refuses a push to `main` whose commit doesn't match that tree.

### Working with Claude Code

`CLAUDE.md` loads `AGENTS.md`, the rules for every agent and person. `.claude/` adds what Claude Code needs on top:

| Part | What it does |
|---|---|
| `hooks/guard.mjs` | Refuses a push to `main` that hasn't passed `mise run check`, an edit to an applied migration, and a secret written into a file |
| `settings.json` | Allows the everyday commands; asks before a push or a deploy; never reads `.env` files or edits the generated client libraries |
| `../plugins/ia/` | The shared skills (web, mobile, ops-iac, security, design, ai-engineering, finance, legal, content, business) and subagents (code-reviewer, security-auditor, test-writer, researcher, business-reviewer); see [How we build](engineering.md#skills-and-subagents) |
| `skills/prd-slice` | Builds the next backlog slice: success criteria first, tests alongside, review, the PRD status updated |
| `skills/ship` | Check, push, then confirm the deploy and runtime errors |

Personal settings go in `.claude/settings.local.json`, which git ignores. Keep `AGENTS.md` short: only what the code can't
tell an agent. A rule that must always hold belongs in a test or a hook, not more prose.

Commit messages say what changed and why. A change in behaviour updates its doc in the same commit. Releasing the
client libraries and the phone app are separate, in the operations how-tos:
[the libraries](../ops/docs/release-sdks.md) ·
[the phone app](../ops/docs/release-mobile.md).

### Pinned versions

`@vercel/queue` is pinned to 0.11.0. With 0.11.1, deleting and recreating best-of lists left the new list unpublished: nothing
was queued, and the "delete all best-of lists and recreate them" browser journey failed every time (found 2026-12-03). Unpin it
only with that journey passing.

### Patched dependencies

None today. A fix to a dependency goes in `patches/` as a pnpm patch, listed under `patchedDependencies` in
`pnpm-workspace.yaml` (add `COPY patches patches` to `apps/site/deploy/Containerfile` too, before its install); pnpm fails the install if a patch no longer applies, so an upgrade can't silently drop it. The last
one (`@tanstack/solid-query` rc.5, [TanStack/query#12031](https://github.com/TanStack/query/issues/12031)) went when
rc.6 shipped the fix; a smoke test in `e2e/smoke.spec.ts` checks that a public page asks the API once per query.

Read next: [Architecture](architecture.md) · [How it works](how-it-works.md) · [The API](api.md) ·
[Client libraries](sdks.md) · [The phone app](mobile.md) · [Environment](environment.md) ·
[Troubleshooting](troubleshooting.md) · [Operational how-tos](../ops/docs/README.md)
