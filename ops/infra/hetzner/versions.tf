# @purpose OpenTofu and provider versions for Internet Adventurer's cold-standby cluster on Hetzner Cloud.
# @why  Pinned to a minor so a plan made during a drill means the same thing as one made during an outage; bump in a reviewed PR.
terraform {
  required_version = ">= 1.13"
  required_providers {
    hcloud = {
      source  = "hetznercloud/hcloud"
      version = "~> 1.57"
    }
  }
}

# HCLOUD_TOKEN comes from the environment (`use vault "internetadventurer infra"` in ops/.envrc), never from a file. A project token with
# read and write on the "internetadventurer" Hetzner Cloud project only.
provider "hcloud" {}
