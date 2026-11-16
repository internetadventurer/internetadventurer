# @purpose Inputs for the Vercel stack: the team, the project, and the non-secret settings the app reads.
# @why  Only configuration that is safe to read lives here. Secrets (database URL, auth secret, API keys) are set in Vercel from the vault and never pass through
#       OpenTofu, so they never land in state; the app's Admin › Operations lists any required name that is missing.
variable "team_id" {
  description = "Vercel team id (not a secret)."
  type        = string
}

variable "project_id" {
  description = "Id of the existing internetadventurer-com project, adopted by imports.tf."
  type        = string
}

variable "app_repository" {
  description = "GitHub repository the project deploys from, owner/name."
  type        = string
}

variable "settings" {
  description = "Non-secret environment variables for production and preview, by name."
  type        = map(string)
  default = {
    BETTER_AUTH_URL     = "https://internetadventurer.com"
    RESEND_EMAIL_DOMAIN = "internetadventurer.com"
    R2_BUCKET           = "internetadventurer"
    R2_ARCHIVE_BUCKET   = "internetadventurer-archive"
    IA_BURST_PER_MINUTE = "3000"
    TILES_BUCKET        = "internetadventurer-tiles" # private; the app streams it at /tiles/
  }
}
