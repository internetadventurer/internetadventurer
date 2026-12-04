# Incidents, objectives and drills

What counts as an incident, what to do in the first hour, the two service objectives, the restore drills, and what to do
when a secret leaks. Symptom-by-symptom fixes are in the [runbook](runbook.md); how things run is in
[operations.md](operations.md).

## Severity

| Level | What it means | Examples | Respond |
|---|---|---|---|
| **SEV1** | Member data exposed, or the site down for everyone | a privacy leak, a row-level security bug, a leaked database key, the site returning errors | at once |
| **SEV2** | A core feature broken for many, or data at risk | sync stopped, sign-in broken, backups failing two days running | the same day |
| **SEV3** | Degraded, with a workaround | one page slow, one import failing, a third-party source down | this week |

## The first hour

1. **Stop the harm.** Roll back with Vercel's instant rollback to the last good deployment (Vercel › Deployments ›
   Promote), or switch the feature off in Admin. For a data exposure, turn on **Disable the public site** (Admin ›
   Settings › Site; members can still sign in) and rotate `BETTER_AUTH_SECRET`, which signs everyone out.
2. **Write it down as you go:** a dated note with what you saw, when, and what you did. It becomes the postmortem.
3. **Say so.** For SEV1 or SEV2, open a pinned issue on this repository saying what is wrong and when it will be fixed. For
   a personal-data breach, email the people affected, and tell the supervisory authority within 72 hours where the GDPR
   applies.
4. **Fix forward** only once the harm has stopped: a test that reproduces the problem, the fix, `mise run check`, push.

## Postmortem

Within a week of a SEV1 or SEV2, add a short entry to `ops/docs/postmortems/` (`YYYY-MM-DD-what.md`), blameless:

- **What happened**, with a timeline in UTC.
- **Impact:** who was affected, for how long, what data.
- **Why:** the causes, not a person.
- **What changes:** each one a check, a hook, a test or an alert, so it can't happen the same way again, and its owner.

## Service objectives

Two objectives, measured monthly. When one is missed, reliability work comes before features the next month.

| Objective | Target | Measured by |
|---|---|---|
| The site and API answer | 99.5% of minutes (about 3.6 hours down a month) | an external uptime probe on `/api/v1/health` every minute |
| Members' history is fresh | 99% of syncs finish within an hour of a check-in | not measured yet: a sync-lag figure is on the [roadmap](../../docs/roadmap.md) |

**Alerts** go to the maintainer's phone: the uptime probe failing three minutes in a row; Vercel runtime errors above 1%
of requests for ten minutes; the spend guard (see operations.md). GitHub Actions is paused, so nothing on GitHub
watches the site: the probe must run elsewhere (a free external monitor).

## Restore drills

A backup that hasn't been restored is a hope. Each quarter, restore one of each into a scratch place, time it, and add a
row here.

| Date | What | From | Took | Result |
|---|---|---|---|---|
| _next: Q1 2027_ | the database, to a Neon branch at a point in time | Neon history | | |
| _next: Q1 2027_ | one month's backup file, read back | R2 `internetadventurer-backup` | | |
| _next: Q1 2027_ | the cold standby, stood up from the latest backup | [self-hosting](self-hosting.md) | | |

## A secret leaked

Treat any secret that reached a commit, a log, a message or a screenshot as leaked, even if the repository was private
at the time: history is public for good.

1. **Rotate it first, then clean up.** Make the new key, set it in Vercel (and the vault), redeploy, then revoke the old.
2. Order, if several leaked: the database (Neon role password), `BETTER_AUTH_SECRET` and the sealing key (this signs
   everyone out; sealed member credentials must be re-entered), R2 keys, Resend, the Foursquare client secret, GitHub
   and Vercel tokens.
3. Check what the key could reach in its provider's audit log for the time it was exposed.
4. Don't rewrite history to hide it: rotation is what makes it safe. Note it in a postmortem.

Read next: [Runbook](runbook.md) · [Operations](operations.md) · [Security policy](../../SECURITY.md)
