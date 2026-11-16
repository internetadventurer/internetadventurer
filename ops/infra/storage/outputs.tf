# @purpose What the storage stack hands to the app and the jobs: bucket names and the public tiles address.
# @why  The Vercel stack and the Protomaps job read these instead of repeating names, so a rename happens in one place.
output "main_bucket" { value = cloudflare_r2_bucket.main.name }
output "archive_bucket" { value = cloudflare_r2_bucket.archive.name }
output "tiles_bucket" { value = cloudflare_r2_bucket.tiles.name }
output "pmtiles_url" {
  description = "Set as PMTILES_URL (Vercel stack) after the first Protomaps run."
  value       = "https://${cloudflare_r2_managed_domain.tiles.domain}/tiles/planet.pmtiles"
}
