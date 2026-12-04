---
name: ship
description: Ship a finished change to production - check, commit, push main, confirm the Vercel deploy and runtime errors. Use when a change is done and should go live.
disable-model-invocation: true
---
# Ship

Pushing `main` deploys production; the push hook refuses a commit that hasn't passed `mise run check`.

1. `git status` and `git diff --stat`: only the intended files. Docs changed with the behaviour (same commit).
2. Run `mise run check` through the `ia:test-writer` subagent (it reports only failures). Fix the code, not the test. It
   records the checked tree when it passes.
3. Commit: the first line says what changed, the body says why, plain words. Then `git push origin main`
   (`git push origin monorepo:main` from the `monorepo` branch).
4. Confirm the deploy with the Vercel tools (team `team_vXjY6L6mehzNNvH0VOMYFzPB`, project
   `prj_R7nDRnZGtXizrd3acVZ8NH7pgRnk`): the newest production deployment for the commit reaches READY. The team builds
   one deploy at a time, so QUEUED can last a while; check back rather than polling.
5. Run `get_runtime_errors` for the last 30 minutes. Report the commit, the deploy and any errors in three lines.
