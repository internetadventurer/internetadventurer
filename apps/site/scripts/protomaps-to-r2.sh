#!/usr/bin/env bash
# Copy the newest Protomaps daily planet build (~120 GB) into R2 as tiles/planet.pmtiles, streaming (no local disk needed).
# Needs: aws CLI, the primary bucket's keys (S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY, or the older R2_ACCESS_KEY_ID /
# R2_SECRET_ACCESS_KEY) and where it is: R2_ACCOUNT_ID and R2_BUCKET, or S3_ENDPOINT and S3_BUCKET for any S3 store.
# Runs monthly from .github/workflows/protomaps.yml, or by hand on a Mac:  bash scripts/protomaps-to-r2.sh
set -euo pipefail
S3_ENDPOINT="${S3_ENDPOINT:-https://${R2_ACCOUNT_ID:?set R2_ACCOUNT_ID or S3_ENDPOINT}.r2.cloudflarestorage.com}"
export AWS_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID:-${R2_ACCESS_KEY_ID:?set S3_ACCESS_KEY_ID}}" AWS_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY:-${R2_SECRET_ACCESS_KEY:?set S3_SECRET_ACCESS_KEY}}" AWS_DEFAULT_REGION="${S3_REGION:-auto}"
BUCKET="${S3_BUCKET:-${R2_BUCKET:?set R2_BUCKET or S3_BUCKET}}"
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
