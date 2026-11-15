#!/usr/bin/env bash
# Copy the newest Protomaps daily planet build (~120 GB) into R2 as planet.pmtiles, streaming (no local disk needed).
# Needs: aws CLI, S3_ENDPOINT, S3_BUCKET (or TILES_BUCKET), AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY.
# Runs monthly from .github/workflows/protomaps.yml, or by hand on a Mac:  bash scripts/protomaps-to-r2.sh
set -euo pipefail
BUCKET="${TILES_BUCKET:-${S3_BUCKET:?set S3_BUCKET or TILES_BUCKET}}"
KEY="${TILES_KEY:-planet.pmtiles}"
day() { date -u -d "-$1 day" +%Y%m%d 2>/dev/null || date -u -v-"$1"d +%Y%m%d; }   # GNU or BSD date
for i in 0 1 2 3 4 5 6; do
  url="https://build.protomaps.com/$(day "$i").pmtiles"
  size=$(curl -sfIL "$url" | awk 'tolower($1)=="content-length:"{print $2}' | tr -d '\r' | tail -1 || true)
  [ -n "${size:-}" ] && break
done
[ -n "${size:-}" ] || { echo "No Protomaps build found in the last week" >&2; exit 1; }
echo "Streaming $url ($((size / 1024 / 1024 / 1024)) GB) to s3://$BUCKET/$KEY"
# aws needs --expected-size to choose part sizes for a >50 GB stream
curl -sfL --retry 5 --retry-all-errors "$url" | aws s3 cp - "s3://$BUCKET/$KEY.next" --endpoint-url "$S3_ENDPOINT" --expected-size "$size" --content-type application/vnd.pmtiles
# swap in only once the whole file is there, so a failed run never leaves a broken map
aws s3 cp "s3://$BUCKET/$KEY.next" "s3://$BUCKET/$KEY" --endpoint-url "$S3_ENDPOINT" --copy-props none --content-type application/vnd.pmtiles
aws s3 rm "s3://$BUCKET/$KEY.next" --endpoint-url "$S3_ENDPOINT"
echo "Done. Purge the tiles domain's Cloudflare cache so browsers pick up the new file."
