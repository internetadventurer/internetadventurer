# @purpose Adopt the main bucket that already exists (created by hand before this repository) instead of creating a second one.
# @why  OpenTofu import blocks are reviewable and run with `tofu plan`/`apply`; the backup bucket is new and is created normally.
import {
  to = cloudflare_r2_bucket.main
  id = "${var.account_id}/${var.main_bucket}/default"
}
