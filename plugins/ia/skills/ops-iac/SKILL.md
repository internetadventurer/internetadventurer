---
name: ops-iac
description: Runs production safely: OpenTofu, DNS, Vercel, Neon, R2, data jobs, backups, incidents and objectives. Use when changing ops/, deploying, or handling an incident.
---
# Operations and infrastructure as code

Production changes go through code, a plan, a review of the plan, and then an apply. Nothing is changed by hand in a
dashboard that a stack owns. A backup that has never been restored doesn't count.

## Process
1. **Read the ops rules** (`ops/AGENTS.md`) and the map (`ops/README.md`).
2. **Change the code,** then `mise run ops:check` (formatting, the jobs' Python and shell, the cost model) and, for a
   stack, `mise run ops:validate` and `mise run ops:plan <stack>`. Read the whole plan.
3. **Apply only with the maintainer's yes** (`tofu apply`, `dnscontrol push`). Never apply from an agent unattended.
4. **Write it down:** the runbook for a new failure mode, the incident guide for a new kind of incident.

## The rules that matter most
- **Secrets never live in code or state:** they come from the vault in memory and are set in Vercel and GitHub by hand.
  State is encrypted. Every file starts with `@purpose` and `@why`.
- **Every push to `main` deploys:** the pre-push hook requires `mise run check` on that exact tree. Roll back with
  Vercel's instant rollback first, then fix forward.
- **Costs:** the paid-API rule in `AGENTS.md`; a spend limit or pause on every provider (see `finance`).
- **Reliability:** two service objectives (the site answers, history is fresh), each measured and alerting; an
  external uptime probe; quarterly restore drills recorded in the incident guide.
- **The cold standby** (the container on Kubernetes) stays buildable and documented; a drill proves it.

Full checklist with sources: [references/checklist.md](references/checklist.md).

## Red flags
- A plan that destroys or replaces a stateful resource (database, bucket, DNS zone).
- A secret in a file, a log, a plan output or a commit (rotate first, then clean up).
- A dashboard change to something a stack owns.

## Verification
`mise run ops:check`; for stacks, `ops:validate` and the plan text; for jobs, a dry run; after a deploy, the Vercel
deployment is READY and runtime errors are clean.

## In Internet Adventurer
Rules: `ops/AGENTS.md`; map: `ops/README.md`; stacks in `ops/infra/`, jobs in `ops/jobs/`; incidents, objectives, drills
and a leaked secret: `ops/docs/incidents.md`; symptom to fix: `ops/docs/runbook.md`; the cold standby:
`ops/docs/self-hosting.md`. Tasks: `mise run ops:check`, `ops:validate`, `ops:plan <stack>`.

## Learnings
- 2026-12-04: the check workflows never ran while GitHub Actions was paused; the local pre-push gate is the real check.
- 2026-12-04: long checks die when a cloud session restarts; run them resumably, one test file at a time.
