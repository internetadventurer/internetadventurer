# @purpose Adopt the existing Vercel project and apex domain rather than creating new ones.
# @why  The project predates this repository. Import, run `tofu plan`, and align the code until the plan is empty before the first apply; existing settings
#       variables with the same names must be imported too (`tofu import 'vercel_project_environment_variable.setting["R2_BUCKET"]' <project>/<env id>`).
import {
  to = vercel_project.app
  id = "${var.team_id}/${var.project_id}"
}

import {
  to = vercel_project_domain.apex
  id = "${var.team_id}/${var.project_id}/internetadventurer.com"
}
