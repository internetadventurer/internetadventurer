# @purpose Internet Adventurer's two R2 buckets: internetadventurer (everything the site uses: media/, cache/, tiles/ and recent backups) and
#          internetadventurer-backup (long-term storage only: monthly and yearly backups on Infrequent Access).
# @why  The app (server/features/storage.ts) uses exactly these two, each with its own API token, so a leaked key for one never reaches the
#       other. Names, provider and classes are chosen in Admin › Backups › Storage; this stack makes the buckets and their lifecycle rules
#       reviewable and repeatable: cache/ can't grow forever, abandoned multipart uploads (the 120 GB tiles upload) are cleared, and new
#       backup objects default to Infrequent Access. Nothing is public: the app streams tiles from internetadventurer.com/tiles/.
locals {
  day = 86400
}

resource "cloudflare_r2_bucket" "main" {
  account_id = var.account_id
  name       = var.main_bucket
  location   = "enam" # eastern North America, next to Vercel iad1 and Neon us-east
}

resource "cloudflare_r2_bucket" "backup" {
  account_id    = var.account_id
  name          = var.backup_bucket
  location      = "enam"
  storage_class = "InfrequentAccess" # $0.01 instead of $0.015 per GB-month; 30-day minimum; reads cost $0.01 per GB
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
      id         = "tiles-abandoned-uploads" # the monthly 120 GB planet upload is multipart; a failed run must not leave parts billing
      enabled    = true
      conditions = { prefix = "tiles/" }
      abort_multipart_uploads_transition = {
        condition = { type = "Age", max_age = 2 * local.day }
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

resource "cloudflare_r2_bucket_lifecycle" "backup" {
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.backup.name
  rules = [{
    id         = "abandoned-uploads"
    enabled    = true
    conditions = { prefix = "" }
    abort_multipart_uploads_transition = {
      condition = { type = "Age", max_age = 7 * local.day }
    }
  }]
}
