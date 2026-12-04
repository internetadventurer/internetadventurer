# @purpose OpenTofu and provider versions for the GitHub repositories' settings.
# @why  Pinned to a minor so plans are stable; the lock file records the exact build.
terraform {
  required_version = ">= 1.13"
  required_providers {
    github = {
      source  = "integrations/github"
      version = "~> 6.13"
    }
  }
}

# GITHUB_TOKEN comes from the environment (`ia_vault` in `.envrc`): a fine-grained token with Administration and Secrets on the two repositories.
provider "github" {
  owner = var.owner
}
