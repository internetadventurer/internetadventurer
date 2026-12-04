# @purpose OpenTofu and provider versions for the Vercel project that runs the app.
# @why  Pinned to a minor so plans are stable; the lock file records the exact build.
terraform {
  required_version = ">= 1.13"
  required_providers {
    vercel = {
      source  = "vercel/vercel"
      version = "~> 5.27"
    }
  }
}

# VERCEL_API_TOKEN comes from the environment (`ia_vault` in `.envrc`), scoped to the one team.
provider "vercel" {
  team = var.team_id
}
