# @purpose The Vercel project for internetadventurer.com: region, Node, Git deploys, domains, and the non-secret settings.
# @why  These were set by hand in the dashboard; declaring them makes a change a reviewed diff and a lost project rebuildable. Secrets stay out (see variables.tf).
resource "vercel_project" "app" {
  name                       = "internetadventurer-com"
  framework                  = null # the app's own build (vercel.json), not a framework preset
  node_version               = "26.x"
  serverless_function_region = "iad1"
  root_directory             = "apps/site" # the monorepo: the app builds from here, with the workspace root included
  git_repository = {
    type              = "github"
    repo              = var.app_repository
    production_branch = "main"
  }
  # previews stay behind Vercel Authentication; production is public
  vercel_authentication = {
    deployment_type = "standard_protection"
  }
}

resource "vercel_project_domain" "apex" {
  project_id = vercel_project.app.id
  domain     = "internetadventurer.com"
}

resource "vercel_project_domain" "www" {
  project_id           = vercel_project.app.id
  domain               = "www.internetadventurer.com"
  redirect             = vercel_project_domain.apex.domain
  redirect_status_code = 308
}

resource "vercel_project_environment_variable" "setting" {
  for_each   = var.settings
  project_id = vercel_project.app.id
  key        = each.key
  value      = each.value
  target     = ["production", "preview"]
  sensitive  = false
}
