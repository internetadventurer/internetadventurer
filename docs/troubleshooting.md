<img src="assets/banner-troubleshooting.svg" alt="Troubleshooting: Symptoms, causes and fixes." width="100%" />

Symptoms first, then the likely cause and the fix. Running the service (site down, bill rising, offline mode, data jobs, infrastructure): the [runbook](../ops/docs/runbook.md).

## For explorers

| What you see | Why | What to do |
|---|---|---|
| "Your beta access is pending approval" | New accounts are approved by hand | Wait for the email; nothing to do |
| "No checkins yet" | Your first sync is still running | Watch progress on Account; big histories take an hour or two |
| "Rate limited · resumes 3:40 pm" in the sidebar | Foursquare asked us to slow down | It resumes on its own at that time |
| A part of a page says "couldn't load" with a reason | That one section failed; the rest of the page is fine | The message says what failed and what to do; tap *Try again*. If it keeps happening, quote the reference (ref …) to the administrator |
| "You're offline: showing the copy saved on this device" | No connection; you saved an offline copy | Everything you saved still works; changes wait until you're back |
| Maps are blank or grey | Map tiles couldn't load | They switch to a backup map automatically; reload once |
| Photos missing | Foursquare's photo server didn't answer | Archived photos still load; others come back when Foursquare does |
| Sign-in with Foursquare fails | Foursquare is down, or you denied access | Try again; if Foursquare is down, the login page offers a magic link by email |
| "Foursquare didn't let this account connect yet" | Foursquare hasn't opened sign-in to new accounts for this app yet | Nothing on your side; try again in a few days |
| No "Top rated" list for a city | Paid lookups are off, and nobody has looked that city up yet | Lists for cities already looked up still appear; new ones arrive if the administrator allows paid lookups |
| The home page shows only the logo, and other pages go back to it | The administrator has switched the public site off | Members: sign in at /authentication/login. Administrator: Admin › Settings › Public site |
| Live races say "paused" | The site is in minimal cost mode | Daily games and challenges still work; races return when the mode lifts |
| Search finds nothing for a neighborhood | Neighborhood data is added monthly | Search by the place's name meanwhile |
| The street lookup says "We couldn't find that address" | It looks up US addresses only, through the US Census Geocoder | Include the street, the city and the state; addresses outside the US aren't covered yet |
| "Internet Adventurer is in offline mode" banner | A service behind the site is recovering | Browse as normal: you're seeing data saved a little earlier; changes are paused for a few minutes |

## For developers and the administrator

| Symptom | Likely cause | Fix |
|---|---|---|
| Every page renders blank; console shows *Transition was aborted because of timeout* | A component read a disabled TanStack query's `.data` (Solid 2 suspends on it) | Guard reads behind the enabling condition, or use a plain signal + fetch |
| API 401 "Sign in with Foursquare first" on a new public endpoint | Path not in `PUBLIC_API` in `server/app.ts` | Add it; public handlers read `c.get("maybeUser")`, not `user` |
| Member query returns nothing for a new shared table | `ia_member` role lacks a grant | Add `GRANT SELECT ON <table> TO ia_member` in a migration |
| `drizzle-kit generate` produces an index on an expression that fails | Function in the expression isn't immutable (e.g. `array_to_string`) | Store a computed column and index that |
| Playwright `page.route` doesn't intercept an API call | The service worker answered first | Create the context with `serviceWorkers: "block"` |
| Tests flake on rate limits | Limits too tight for a fast suite | The rate-limit scale setting (50 in tests); change it with `override()` from `server/config.ts`, not an environment variable |
| `scripts/check-links.ts` reports a dead outside link | A site moved | Update the link in the file it names. The weekly links workflow is paused with GitHub Actions, so run `pnpm --filter @internetadventurer/site exec tsx scripts/check-links.ts` yourself |
| A paid call happened but nothing was stored | The `ia_member` role lacks a grant on `paid_places` / `paid_searches` | Grants live in the migrations: `SELECT, INSERT, UPDATE` on `paid_places`, `SELECT, INSERT` on `paid_searches` |
| `tsc` fails with "declared but its value is never read" | `noUnusedLocals` is on in both projects | Remove the leftover import or variable (it's dead code) |
| `pnpm --filter @internetadventurer/site unused:prod` lists `server/dev.ts` | It's the local dev server, never deployed | Expected; nothing to do |
| `mise run setup` stops at "No container runtime" | Podman (or Docker) isn't installed | `brew install podman` (macOS) or `sudo apt install podman docker-compose-v2` (Ubuntu); `scripts/compose` starts Podman's machine itself, then run it again |
| `scripts/compose up` fails: port is already allocated | Something else uses 5433, 9000 or 9001 | Set `IA_DB_PORT`, `IA_S3_PORT` or `IA_S3_CONSOLE_PORT` and run setup again (it writes the new port into `.env` only on a fresh `.env`) |
| Sign-in loops back to the login page locally | Missing Foursquare id and secret, or the redirect URI isn't registered | Fill `FOURSQUARE_CLIENT_ID` / `FOURSQUARE_CLIENT_SECRET` in `.env`; register `http://localhost:8000/api/v1/integrations/swarm/callback` |
| "Object storage refused the keys (put …)" | The bucket's token is wrong or doesn't cover that bucket | Check `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` (or the `BACKUP_S3_*` pair) and the bucket in Admin › Backups › Storage |
| Admin › Backups: "Check failed" on the backup bucket | Its keys, name or endpoint don't match | The message names the step that failed; fix it and press *Check now*. Backups stay in the primary bucket meanwhile |
| A setting in the environment has no effect | Settings are never read from the environment | Change it in Admin › Settings and delete the variable |
| `pnpm install` fails applying a patch | A dependency was upgraded and its patch in `patches/` no longer applies (there are none today) | If the release includes the fix, delete the patch; otherwise regenerate it (see [development](development.md#patched-dependencies)) |
| Log: `Foursquare token exchange failed (400 access_denied)` | Foursquare refused to issue a token: the app isn't open to that account yet (or, for the developer's own account, the app's client secret or status changed) | The login page says "didn't let this account connect yet" (`error=foursquare_access_denied`). If your own account gets it, check the app in the [Foursquare developer console](https://foursquare.com/developers/home) and that `FOURSQUARE_CLIENT_SECRET` matches it |
| The public site stays off (or on) for a minute after switching it | The CDN keeps `/api/v1/public/site` for 30 seconds and each middleware instance remembers it for 15 | Wait a minute; nothing to fix |
| A map test can't find `.maplibregl-canvas` | Maps load only as they near the screen | Scroll the map's card into view first (`scrollIntoViewIfNeeded()`) |
| Vercel build log: `TS2688: Cannot find type definition file for 'node'` | Vercel compiles each function from a temporary `tsconfig.json` in `/tmp` that extends ours, so type packages are looked up from `/tmp` | Keep `"typeRoots": ["./node_modules/@types"]` in `tsconfig.json` (paths there resolve from our repo) |
| `pnpm audit` flags a package only reachable through another dependency | No release of the parent allows the patched version yet | Pin the patched version under `overrides` in `pnpm-workspace.yaml` (pnpm reads overrides only there, for the whole workspace), scoped to that parent with `parent>child`, after checking the parent only uses an API the new version keeps; drop it once the parent catches up |
| `scripts/docs.ts --check` fails | A doc lost its banner, or a relative link points at a missing file | Run `mise run docs`, keep the banner as the first line, fix the link |
