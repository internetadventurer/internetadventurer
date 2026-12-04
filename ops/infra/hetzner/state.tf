# @purpose Where this stack's state lives (an R2 bucket of its own) and how it is encrypted (OpenTofu client-side AES-GCM, enforced).
# @why  State holds every managed attribute, so it never sits on a laptop or in git: it lives in the internetadventurer-tofu-state bucket with a lock file, and is
#       encrypted before it leaves the machine with a passphrase from the vault (TF_VAR_state_passphrase via `ia_vault` in `.envrc`). OpenTofu evaluates these variables early.
variable "state_passphrase" {
  description = "Passphrase for state and plan encryption (vault item \"internetadventurer infra\")."
  type        = string
  sensitive   = true
}

variable "state_account_id" {
  description = "Cloudflare account id of the state bucket."
  type        = string
}

terraform {
  backend "s3" {
    bucket                      = "internetadventurer-tofu-state"
    key                         = "hetzner/terraform.tfstate"
    region                      = "auto"
    use_lockfile                = true
    use_path_style              = true
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_metadata_api_check     = true
    skip_s3_checksum            = true
    endpoints = {
      s3 = "https://${var.state_account_id}.r2.cloudflarestorage.com"
    }
  }

  encryption {
    key_provider "pbkdf2" "state" {
      passphrase = var.state_passphrase
    }
    method "aes_gcm" "state" {
      keys = key_provider.pbkdf2.state
    }
    state {
      method   = method.aes_gcm.state
      enforced = true
    }
    plan {
      method   = method.aes_gcm.state
      enforced = true
    }
  }
}
