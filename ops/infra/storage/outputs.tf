# @purpose What the storage stack hands on: the two bucket names, to enter in Admin › Backups › Storage (they are settings, not variables).
# @why  The app reads bucket names from its own settings; these outputs make the values to type there come from one place.
output "main_bucket" { value = cloudflare_r2_bucket.main.name }
output "backup_bucket" { value = cloudflare_r2_bucket.backup.name }
