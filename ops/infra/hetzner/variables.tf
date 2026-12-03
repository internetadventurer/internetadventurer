# @purpose Inputs of the Hetzner standby: whether it is running, where, how big, and who may reach the Kubernetes and Talos APIs.
# @why  `active` is the whole cold-standby switch: false (the default) keeps nothing running and costs nothing; true builds the cluster
#       for a failover or a drill. Everything else has a safe default so a failover is one variable away.
variable "active" {
  description = "false: cold standby, nothing exists. true: build the cluster (a failover or a drill)."
  type        = bool
  default     = false
}

variable "location" {
  description = "Hetzner location: fsn1, nbg1 or hel1 (EU), ash or hil (US; dearer and only the CPX/CCX types)."
  type        = string
  default     = "fsn1"
}

variable "server_type" {
  description = "Node type. cpx22 (2 dedicated-feel AMD vCPU, 4 GB) is orderable everywhere; cx23 or cax11 are cheaper when Hetzner offers them again."
  type        = string
  default     = "cpx22"
}

variable "nodes" {
  description = "Talos nodes, each a control plane that also runs workloads (three keeps etcd and CloudNativePG highly available)."
  type        = number
  default     = 3
  validation {
    condition     = contains([1, 3, 5], var.nodes)
    error_message = "Use 1 (a drill), 3 or 5 nodes: etcd needs an odd number."
  }
}

variable "talos_image_id" {
  description = "Id of the Talos snapshot uploaded with hcloud-upload-image (see ops/infra/kubernetes/hetzner-talos/README.md). Kept between drills: about €0.02 a month."
  type        = string
  default     = ""
}

variable "admin_cidrs" {
  description = "Addresses allowed to reach the Kubernetes API (6443) and the Talos API (50000), e.g. your office or VPN exit."
  type        = list(string)
  default     = []
}
