#!/usr/bin/env bash
# @purpose Copy the newest Protomaps planet build into R2 as tiles/planet.pmtiles (about 120 GB, streamed, no local disk).
# @why  Self-hosted tiles cost about $2 a month on R2 with no egress fees, against per-tile billing elsewhere; a monthly refresh keeps the map current.
#       Runs from .github/workflows/ia-protomaps.yml into the primary bucket's tiles/ folder (TILES_BUCKET names the bucket).
# Copy the newest Protomaps daily planet build (~120 GB) into R2 as tiles/planet.pmtiles, streaming (no local disk needed).
# Needs: aws CLI, R2_ACCOUNT_ID (or S3_ENDPOINT), the primary bucket's S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY (older R2_* names work) and TILES_BUCKET
# (the generic S3_ENDPOINT / S3_BUCKET / AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY work too).
# By hand:  TILES_BUCKET=internetadventurer bash ia/jobs/protomaps-to-r2.sh   (R2 keys from `use vault`)
set -euo pipefail
S3_ENDPOINT="${S3_ENDPOINT:-https://${R2_ACCOUNT_ID:?set R2_ACCOUNT_ID or S3_ENDPOINT}.r2.cloudflarestorage.com}"
export AWS_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID:-${R2_ACCESS_KEY_ID:?set S3_ACCESS_KEY_ID}}" AWS_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY:-${R2_SECRET_ACCESS_KEY:?set S3_SECRET_ACCESS_KEY}}" AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"
BUCKET="${TILES_BUCKET:-internetadventurer}"
KEY="${TILES_KEY:-tiles/planet.pmtiles}"   # the tiles/ folder of the bucket layout (server/features/storage.ts)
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
echo "Done. The site serves it at /tiles/planet.pmtiles."
