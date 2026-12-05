#!/usr/bin/env bash
# @purpose Run one data job inside Vercel Sandbox, then report how it went to the site, which stops the sandbox.
# @why  The site starts jobs in Sandbox (apps/site/server/features/jobs.ts) and returns at once; this is the other end.
#       Reporting back settles the job's cost to its real length and keeps the end of its log for Admin › Data.
# Usage (by the site, in the sandbox's checkout): bash ops/jobs/sandbox-run.sh uv run ops/jobs/places/enrich.py --minutes 300
# Needs: JOB, SITE_URL, CRON_SECRET (set by the site), plus the job's own keys.
set -uo pipefail
log=/tmp/job.log
: > "$log"
export PATH="$HOME/.local/bin:$PATH"
# uv (and the aws CLI for the jobs that upload to R2) from PyPI; uv fetches the Python version each script asks for
if ! command -v uv >/dev/null; then python3 -m pip install --user --quiet uv >>"$log" 2>&1; fi
# the R2 uploads (tiles, the worldwide places import) go through the aws CLI
case "${JOB:-}" in tiles|fsq_os) command -v aws >/dev/null || uv tool install --quiet awscli >>"$log" 2>&1 ;; esac
echo "$(date -u +%FT%TZ) start: $*" | tee -a "$log"
"$@" 2>&1 | tee -a "$log"
code=${PIPESTATUS[0]}
echo "$(date -u +%FT%TZ) exit $code" | tee -a "$log"
body=$(tail -c 2000 "$log" | python3 -c 'import json, os, sys; print(json.dumps({"job": os.environ["JOB"], "code": int(sys.argv[1]), "tail": sys.stdin.read()}))' "$code")
curl -sS --retry 5 --retry-all-errors -m 30 -X POST "$SITE_URL/api/v1/system/jobs/done" \
  -H "authorization: Bearer $CRON_SECRET" -H "content-type: application/json" --data-binary "$body" || true
exit "$code"
