# A new developer from zero

From "you're in" to a first change running in production, in order. Each step says who does it: **you** (the new
developer) or **an admin** (whoever runs the GitHub organisation and the vault).

## 1. A machine

**You.** A laptop that's locked down, with your keys safe: follow [Your laptop from zero](laptop-from-zero.md), which
ends with the toolchain installed. On a machine you don't control, use the dev container instead (step 4) and keep
keys off it.

## 2. Access

**An admin**, then **you**:

| What | Who grants it | Why |
|---|---|---|
| GitHub: `internetadventurer/internetadventurer` (write) and `internetadventurer/data` (write) | an admin adds you; you turn on two-factor with a passkey | the code and these how-tos |
| The vault (Vaultwarden) | an admin invites you to the developer collection | dev keys: each custom field of the item is one variable, loaded in memory by `direnv` (`.envrc`), never written to disk |
| Vercel, Neon, Cloudflare | only for operations work, read-only first | production; most changes never need them |
| An account on internetadventurer.com | you sign up; an admin approves it in Admin › Members | to see the real site |

Nothing above needs a production secret on your laptop: deploying goes through `ia deploy` and the platforms.

## 3. The repository

**You.**

```sh
gh auth login
gh repo clone internetadventurer/internetadventurer && cd internetadventurer && mise run setup
```

Setup installs the toolchain, packages, browsers and local services, writes a `.env` with fresh local secrets,
migrates the database and ends with the doctor (`mise run doctor`), which lists anything still missing with the
command that fixes it. Details: [Development › From zero](../../docs/development.md#from-zero). Working on the open data too? Clone
`internetadventurer/data` beside this one (`gh repo clone internetadventurer/data`); `mise run opendata:pull` reads its
release from there.

## 4. Or the dev container

**You.** Open the repository in VS Code, Cursor or a Codespace and choose **Reopen in Container**: the same result,
with Postgres and the S3 store running beside you ([Development › The dev container](../../docs/development.md#the-dev-container)).

## 5. See it work

```sh
mise run demo     # http://localhost:8090: the whole site with a demo member, offline
```

Sign in with Foursquare: you're the administrator of a demo with about 600 check-ins. Walk every hub and Admin.

## 6. Learn the shape

Read, in this order: the [README](../../README.md), [Development](../../docs/development.md) (tasks, conventions,
where to change things), [Architecture](../../docs/architecture.md), and the [vision](../../docs/vision.md). For the
API: [The API](../../docs/api.md) and [Client libraries](../../docs/sdks.md).

## 7. A first change

**You.** Pick something small, make it on a branch, and before asking for review run every gate:

```sh
mise run check    # types, unused code, docs, build, server and browser tests, the ops checks
```

GitHub Actions is paused (billing), so nothing runs these for you on a pull request: run them yourself and say so.

A change in behaviour updates its doc in the same commit. **An admin** reviews and merges; deploying is
`ia deploy` (every check again, then a push that Vercel deploys).

## 8. On call (later)

Read [Operations](operations.md) and the [Runbook](runbook.md), and walk the quarterly failover drill in
[Hosting](hosting.md) once with someone who has done it.
