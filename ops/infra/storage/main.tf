# @purpose Internet Adventurer's R2 buckets: the main bucket (four folders), an Infrequent Access archive for long-term backups, and a private tiles bucket.
# @why  The app's storage layout (server/features/storage.ts in the app) expects these three; declaring them here makes their settings reviewable and
#       repeatable: lifecycle rules keep cache/ from growing forever and clear abandoned multipart uploads, the archive defaults new objects to
#       Infrequent Access, and the tiles live in their own private bucket: the app streams them from internetadventurer.com/tiles/
#       (byte ranges over the S3 API), so nothing here is public and no CORS rule or public domain is needed.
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
