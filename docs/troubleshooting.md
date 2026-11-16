# Troubleshooting

Symptoms first, then the likely cause and the fix. Running the service (site down, bill rising, offline mode, data jobs, infrastructure): the [runbook](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/runbook.md) in internetadventurer-operations.

## For explorers

| What you see | Why | What to do |
|---|---|---|
| "Your beta access is pending approval" | New accounts are approved by hand | Wait for the email; nothing to do |
| "No checkins yet" | Your first sync is still running | Watch progress on Account; big histories take an hour or two |
| "Rate limited · resumes 3:40 pm" in the sidebar | Foursquare asked us to slow down | It resumes on its own at that time |
| A page shows "Couldn't load this part · Try again" | One section failed; the rest of the page is fine | Tap *Try again*; if it persists, the service may be busy |
| "You're offline: showing the copy saved on this device" | No connection; you saved an offline copy | Everything you saved still works; changes wait until you're back |
| Maps are blank or grey | Map tiles couldn't load | They switch to a backup map automatically; reload once |
| Photos missing | Foursquare's photo server didn't answer | Archived photos still load; others come back when Foursquare does |
| Sign-in with Foursquare fails | Foursquare is down, or you denied access | Try again; if Foursquare is down, the login page offers a magic link by email |
| "Foursquare didn't let this account connect yet" | Foursquare hasn't opened sign-in to new accounts for this app yet | Nothing on your side; try again in a few days |
| No "Top rated" list for a city | Paid lookups are off, and nobody has looked that city up yet | Lists for cities already looked up still appear; new ones arrive if the administrator allows paid lookups |
| Live races say "paused" | The site is in minimal cost mode | Daily games and challenges still work; races return when the mode lifts |
| Search finds nothing for a neighborhood | Neighborhood data is added monthly | Search by the place's name meanwhile |
| "Internet Adventurer is in offline mode" banner | A service behind the site is recovering | Browse as normal: you're seeing data saved a little earlier; changes are paused for a few minutes |

## For developers and the administrator

| Symptom | Likely cause | Fix |
|---|---|---|
| Every page renders blank; console shows *Transition was aborted because of timeout* | A component read a disabled TanStack query's `.data` (Solid 2 suspends on it) | Guard reads behind the enabling condition, or use a plain signal + fetch |
| API 401 "Sign in with Foursquare first" on a new public endpoint | Path not in `PUBLIC_API` in `server/app.ts` | Add it; public handlers read `c.get("maybeUser")`, not `user` |
| Member query returns nothing for a new shared table | `ia_member` role lacks a grant | Add `GRANT SELECT ON <table> TO ia_member` in a migration |
| `drizzle-kit generate` produces an index on an expression that fails | Function in the expression isn't immutable (e.g. `array_to_string`) | Store a computed column and index that |
| Playwright `page.route` doesn't intercept an API call | The service worker answered first | Create the context with `serviceWorkers: "block"` |
| Tests flake on rate limits | Limits too tight for a fast suite | `RATE_LIMIT_SCALE` (50 in tests) |
| Weekly "Dead external links" issue | A site moved | Update the link in the file named in the issue |
| A paid call happened but nothing was stored | The `ia_member` role lacks a grant on `paid_places` / `paid_searches` | Grants live in the migrations: `SELECT, INSERT, UPDATE` on `paid_places`, `SELECT, INSERT` on `paid_searches` |
| `tsc` fails with "declared but its value is never read" | `noUnusedLocals` is on in both projects | Remove the leftover import or variable (it's dead code) |
| `npm run unused:prod` lists `server/dev.ts` | It's the local dev server, never deployed | Expected; nothing to do |
