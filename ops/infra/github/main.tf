# @purpose Safety settings on the app and operations repositories: no force pushes or deletions of main, secret scanning with push protection, Dependabot security updates.
# @why  Pushing main deploys production, so main must keep a straight, recoverable history; and a leaked key should be stopped at `git push`, not found later.
#       Deliberately not required: reviews or status checks before a push to main (the deploy gate is `ia deploy`, which runs every check first).
resource "github_repository_ruleset" "main" {
  for_each    = var.repositories
  name        = "protect main"
  repository  = each.value
  target      = "branch"
  enforcement = "active"
  conditions {
    ref_name {
      include = ["~DEFAULT_BRANCH"]
      exclude = []
    }
  }
  rules {
    deletion         = true
    non_fast_forward = true
  }
}

resource "github_repository_dependabot_security_updates" "repo" {
  for_each   = var.repositories
  repository = each.value
  enabled    = true
}

# Secret scanning and push protection are repository settings; they are read here and enforced by the check below rather than managed,
# because github_repository would also take over every other setting of the repository.
data "github_repository" "repo" {
  for_each  = var.repositories
  full_name = "${var.owner}/${each.value}"
}

check "secret_scanning" {
  assert {
    condition     = alltrue([for r in data.github_repository.repo : try(r.security_and_analysis[0].secret_scanning_push_protection[0].status, "enabled") == "enabled"])
    error_message = "Turn on secret scanning push protection (Settings › Code security) for every repository in var.repositories."
  }
}

# Non-secret settings the operations workflows read (secrets are set from the vault: CRON_SECRET, R2_*, HF_TOKEN, NOMINATIM_EMAIL, IA_BOT_TOKEN).
resource "github_actions_variable" "ops" {
  for_each = {
    UPSTREAM_REPOSITORY = coalesce(var.core_repository, "${var.owner}/operations")
    TILES_BUCKET        = "internetadventurer" # the primary bucket; the job writes tiles/planet.pmtiles
  }
  repository    = var.repositories["ops"]
  variable_name = each.key
  value         = each.value
}
