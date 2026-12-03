# @purpose Internet Adventurer's secondary site on Hetzner Cloud, kept cold: a private network, a firewall, Talos Linux nodes and a load
#          balancer for the web, created only when `active = true`.
# @why  Vercel is the primary. If Vercel or Neon is down for long, or we leave them, this is the way out: the app's container, Helm chart and
#       CloudNativePG restore from the same R2 backups. Cold means €0 a month until it's needed; the trade is about an hour to stand up
#       (see ops/docs/hosting.md for the failover steps and the cost comparison).
locals {
  n      = var.active ? var.nodes : 0
  labels = { app = "internetadventurer", role = "standby" }
}

resource "hcloud_network" "ia" {
  count    = var.active ? 1 : 0
  name     = "internetadventurer"
  ip_range = "10.30.0.0/16"
  labels   = local.labels
}

resource "hcloud_network_subnet" "nodes" {
  count        = var.active ? 1 : 0
  network_id   = hcloud_network.ia[0].id
  type         = "cloud"
  network_zone = contains(["ash"], var.location) ? "us-east" : contains(["hil"], var.location) ? "us-west" : "eu-central"
  ip_range     = "10.30.1.0/24"
}

resource "hcloud_firewall" "nodes" {
  count  = var.active ? 1 : 0
  name   = "internetadventurer-nodes"
  labels = local.labels
  dynamic "rule" {
    for_each = length(var.admin_cidrs) > 0 ? { k8s = "6443", talos = "50000" } : {}
    content {
      description = rule.key
      direction   = "in"
      protocol    = "tcp"
      port        = rule.value
      source_ips  = var.admin_cidrs
    }
  }
  # the web reaches the nodes only through the load balancer, over the private network: no public port is open otherwise
}

resource "hcloud_placement_group" "spread" {
  count  = var.active ? 1 : 0
  name   = "internetadventurer"
  type   = "spread"
  labels = local.labels
}

resource "hcloud_server" "node" {
  count              = local.n
  name               = "ia-${count.index + 1}"
  server_type        = var.server_type
  image              = var.talos_image_id
  location           = var.location
  placement_group_id = hcloud_placement_group.spread[0].id
  firewall_ids       = [hcloud_firewall.nodes[0].id]
  labels             = merge(local.labels, { node = "ia-${count.index + 1}" })
  public_net {
    ipv4_enabled = true # Talos and the image registry need outbound IPv4; inbound is closed by the firewall
    ipv6_enabled = true
  }
  network {
    network_id = hcloud_network.ia[0].id
    ip         = "10.30.1.${count.index + 10}"
  }
  lifecycle {
    precondition {
      condition     = var.talos_image_id != ""
      error_message = "Set talos_image_id: upload the Talos image first (ops/infra/kubernetes/hetzner-talos/README.md, step 1)."
    }
  }
  depends_on = [hcloud_network_subnet.nodes]
}

resource "hcloud_load_balancer" "web" {
  count              = var.active ? 1 : 0
  name               = "internetadventurer-web"
  load_balancer_type = "lb11"
  location           = var.location
  labels             = local.labels
}

resource "hcloud_load_balancer_network" "web" {
  count            = var.active ? 1 : 0
  load_balancer_id = hcloud_load_balancer.web[0].id
  network_id       = hcloud_network.ia[0].id
  ip               = "10.30.1.5"
}

resource "hcloud_load_balancer_target" "nodes" {
  count            = var.active ? 1 : 0
  type             = "label_selector"
  load_balancer_id = hcloud_load_balancer.web[0].id
  label_selector   = "app=internetadventurer,role=standby"
  use_private_ip   = true
  depends_on       = [hcloud_load_balancer_network.web]
}

# TCP passthrough: TLS ends at the cluster's Gateway (Cilium with cert-manager), so certificates stay in the cluster
resource "hcloud_load_balancer_service" "https" {
  count            = var.active ? 1 : 0
  load_balancer_id = hcloud_load_balancer.web[0].id
  protocol         = "tcp"
  listen_port      = 443
  destination_port = 30443
  proxyprotocol    = false
}

resource "hcloud_load_balancer_service" "http" {
  count            = var.active ? 1 : 0
  load_balancer_id = hcloud_load_balancer.web[0].id
  protocol         = "tcp"
  listen_port      = 80
  destination_port = 30080
  proxyprotocol    = false
}
