# @purpose OpenTofu and provider versions for Internet Adventurer's object storage (Cloudflare R2).
# @why  Pinned to a minor so a plan today and next month mean the same thing; bump in a reviewed PR (the lock file records the exact build).
terraform {
  required_version = ">= 1.13"
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.29"
    }
  }
}

# CLOUDFLARE_API_TOKEN comes from the environment (`use vault "internetadventurer infra"` in ops/.envrc), never from a file.
# The token needs only "Workers R2 Storage: Edit" on the one account.
provider "cloudflare" {}
