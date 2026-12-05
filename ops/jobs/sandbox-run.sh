#!/usr/bin/env bash
# @purpose Run one data job inside Vercel Sandbox, then report how it went to the site, which stops the sandbox.
# @why  The site starts jobs in Sandbox (apps/site/server/features/jobs.ts) and returns at once; this is the other end.
#       Reporting back settles the job's cost to its real length and keeps the end of its log for Admin › Data. The
#       sandbox's own log is gone once it stops, so the tail is also sent every 10 minutes while the job runs.
# Usage (by the site, in the sandbox's checkout): bash ops/jobs/sandbox-run.sh uv run ops/jobs/places/enrich.py --minutes 300
# Needs: JOB, SITE_URL, CRON_SECRET (set by the site), JOB_SECONDS (the job's limit), plus the job's own keys.
set -uo pipefail
log=/tmp/job.log
: > "$log"
export PATH="$HOME/.local/bin:$PATH"

# send the log's tail: final 1 when the job has ended, 0 for a progress update
report() {
  local body
  # the tail is cut at a byte count, which can split a multi-byte character (place names): decode with replacement
  body=$(tail -c 2000 "$log" | python3 -c 'import json, os, sys; print(json.dumps({"job": os.environ["JOB"], "code": int(sys.argv[1]), "final": sys.argv[2] == "1", "tail": sys.stdin.buffer.read().decode("utf-8", "replace")}))' "$1" "$2") || return 0
  curl -sS --fail-with-body --retry 5 --retry-all-errors -m 30 -o /dev/null -X POST "$SITE_URL/api/v1/system/jobs/done" \
    -H "authorization: Bearer $CRON_SECRET" -H "content-type: application/json" --data-binary "$body" >>"$log" 2>&1 \
    || echo "$(date -u +%FT%TZ) couldn't report to $SITE_URL" >>"$log"
}

# uv (and the aws CLI for the jobs that upload to R2) from PyPI; uv fetches the Python version each script asks for
if ! command -v uv >/dev/null; then python3 -m pip install --user --quiet uv >>"$log" 2>&1; fi
# the R2 uploads (tiles, the worldwide places import) go through the aws CLI
case "${JOB:-}" in tiles|fsq_os) command -v aws >/dev/null || uv tool install --quiet awscli >>"$log" 2>&1 ;; esac

# progress every 10 minutes; its own output goes nowhere, so it never holds this script's output open
( while sleep 600; do report 0 0; done ) >/dev/null 2>&1 &
beat=$!
echo "$(date -u +%FT%TZ) start: $*" | tee -a "$log"
# the job gets the limit less five minutes, so this script always has time to report, even when the job overruns
timeout --kill-after=30 "$(( ${JOB_SECONDS:-18000} - 300 ))" "$@" 2>&1 | tee -a "$log"
code=${PIPESTATUS[0]}
pkill -P "$beat" 2>/dev/null; kill "$beat" 2>/dev/null
[ "$code" = 124 ] && echo "$(date -u +%FT%TZ) stopped at its time limit" | tee -a "$log"
echo "$(date -u +%FT%TZ) exit $code" | tee -a "$log"
report "$code" 1
exit "$code"
