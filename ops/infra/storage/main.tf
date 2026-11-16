# @purpose Internet Adventurer's R2 buckets: the main bucket (four folders), an Infrequent Access archive for long-term backups, and a public tiles bucket.
# @why  The app's storage layout (server/features/storage.ts in the app) expects these three; declaring them here makes their settings reviewable and
#       repeatable: lifecycle rules keep cache/ from growing forever and clear abandoned multipart uploads, the archive defaults new objects to
#       Infrequent Access, and the tiles live in their own bucket because a public domain exposes a whole bucket, never just one folder.
locals {
  day = 86400
}

resource "cloudflare_r2_bucket" "main" {
  account_id = var.account_id
  name       = var.main_bucket
  location   = "enam" # eastern North America, next to Vercel iad1 and Neon us-east
}

resource "cloudflare_r2_bucket" "archive" {
  account_id    = var.account_id
  name          = var.archive_bucket
  location      = "enam"
  storage_class = "InfrequentAccess" # $0.01 instead of $0.015 per GB-month; 30-day minimum; reads cost $0.01 per GB
}

resource "cloudflare_r2_bucket" "tiles" {
  account_id = var.account_id
  name       = var.tiles_bucket
  location   = "enam"
}

resource "cloudflare_r2_bucket_lifecycle" "main" {
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.main.name
  rules = [
    {
      id         = "cache-expires"
      enabled    = true
      conditions = { prefix = "cache/" }
      delete_objects_transition = {
        condition = { type = "Age", max_age = var.cache_days * local.day }
      }
    },
    {
      id         = "abandoned-uploads"
      enabled    = true
      conditions = { prefix = "" }
      abort_multipart_uploads_transition = {
        condition = { type = "Age", max_age = 7 * local.day }
      }
    },
  ]
}

resource "cloudflare_r2_bucket_lifecycle" "tiles" {
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.tiles.name
  rules = [{
    id         = "abandoned-uploads" # the monthly 120 GB planet upload is multipart; a failed run must not leave parts billing
    enabled    = true
    conditions = { prefix = "" }
    abort_multipart_uploads_transition = {
      condition = { type = "Age", max_age = 2 * local.day }
    }
  }]
}

# Browsers fetch tiles with HTTP range requests; only GET and HEAD, only from the site.
resource "cloudflare_r2_bucket_cors" "tiles" {
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.tiles.name
  rules = [{
    allowed = {
      methods = ["GET", "HEAD"]
      origins = var.site_origins
      headers = ["Range", "If-Match", "If-None-Match"]
    }
    expose_headers  = ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"]
    max_age_seconds = 86400
  }]
}

# A custom domain (tiles.internetadventurer.com) needs the zone on Cloudflare DNS; while it is on Google Cloud DNS the tiles are served from the
# bucket's r2.dev address. The app's Content-Security-Policy must allow whichever host PMTILES_URL uses.
resource "cloudflare_r2_managed_domain" "tiles" {
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.tiles.name
  enabled     = true
}
