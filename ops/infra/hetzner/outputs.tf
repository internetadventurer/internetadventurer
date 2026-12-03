# @purpose What the standby publishes: the web address to point DNS at during a failover, the node addresses for talosctl, and its monthly price.
# @why  A failover needs exactly these values, and the price makes the cost of leaving it running visible in every plan.
output "web_ipv4" {
  description = "Point internetadventurer.com here (ops/infra/dns) to fail over."
  value       = var.active ? hcloud_load_balancer.web[0].ipv4 : null
}

output "node_ipv4" {
  description = "Public addresses of the Talos nodes, for talosctl (firewalled to admin_cidrs)."
  value       = hcloud_server.node[*].ipv4_address
}

output "monthly_eur" {
  description = "List price a month while active (EUR, excl. VAT, June 2026 list): nodes, their IPv4 addresses and the load balancer. Cold: 0."
  value       = var.active ? var.nodes * (lookup({ cpx22 = 19.49, cx23 = 5.49, cax11 = 5.99, cx33 = 8.49 }, var.server_type, 0) + 0.50) + 7.49 : 0
}
