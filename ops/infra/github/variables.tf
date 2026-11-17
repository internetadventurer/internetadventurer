# @purpose Inputs for the GitHub stack: the account that owns the repositories, and their names.
# @why  The owner is an input so this code never names a person, and so the repositories can move to a GitHub organisation without edits.
variable "owner" {
  description = "GitHub user or organisation that owns the repositories."
  type        = string
}

variable "repositories" {
  description = "Repositories this stack looks after."
  type        = map(string)
  default = {
    app = "internetadventurer.com"
    ops = "internetadventurer-operations"
  }
}

variable "core_repository" {
  description = "owner/name of the operations core this repository merges from (ia-upstream). Null means operations under var.owner; set it when the core moves to another account, for example alyrova/operations."
  type        = string
  default     = null
}
