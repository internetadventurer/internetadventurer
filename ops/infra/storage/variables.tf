# @purpose Inputs for the R2 storage stack: the account and the two bucket names.
# @why  Names are inputs, not literals, so the same code describes production and a throwaway test account; defaults are the production names.
variable "account_id" {
  description = "Cloudflare account id that owns the buckets (not a secret; Cloudflare dashboard › R2 › Account details)."
  type        = string
}

variable "main_bucket" {
  description = "The primary bucket: media/, cache/, tiles/ (and backups/ until the backup bucket passes its check). Keys: S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY."
  type        = string
  default     = "internetadventurer"
}

variable "backup_bucket" {
  description = "Long-term backups on Infrequent Access, with its own token. Keys: BACKUP_S3_ACCESS_KEY_ID / BACKUP_S3_SECRET_ACCESS_KEY."
  type        = string
  default     = "internetadventurer-backup"
}

variable "cache_days" {
  description = "Offline-mode copies under cache/ older than this are deleted (the app rewrites what members still view)."
  type        = number
  default     = 90
}
