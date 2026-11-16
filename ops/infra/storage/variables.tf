# @purpose Inputs for the R2 storage stack: the account and the bucket names.
# @why  Names are inputs, not literals, so the same code describes production and a throwaway test account; defaults are the production names.
variable "account_id" {
  description = "Cloudflare account id that owns the buckets (not a secret; Cloudflare dashboard › R2 › Account details)."
  type        = string
}

variable "main_bucket" {
  description = "The one bucket the app runs from: media/, backups/, cache/ and tiles/ (Vercel R2_BUCKET)."
  type        = string
  default     = "internetadventurer"
}

variable "archive_bucket" {
  description = "Long-term backups on Infrequent Access (Vercel R2_ARCHIVE_BUCKET); choose it in Admin › Backups › Storage layout."
  type        = string
  default     = "internetadventurer-archive"
}

variable "tiles_bucket" {
  description = "Self-hosted Protomaps tiles, public, kept apart so a public domain never exposes backups (GitHub secret TILES_BUCKET)."
  type        = string
  default     = "internetadventurer-tiles"
}

variable "site_origins" {
  description = "Origins allowed to read the tiles with range requests."
  type        = list(string)
  default     = ["https://internetadventurer.com", "https://internetadventurer-com.vercel.app"]
}

variable "cache_days" {
  description = "Offline-mode copies under cache/ older than this are deleted (the app rewrites what members still view)."
  type        = number
  default     = 90
}
