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
    main = "internetadventurer" # the site, the phone app, the client libraries and ops/ (the scheduled jobs run here)
    data = "data"               # the open place research
  }
}
