# Talos on Hetzner Cloud

1. Upload the Talos image to Hetzner (`hcloud-upload-image` with the Talos factory image for `hcloud-amd64`).
2. Create three control-plane and two worker servers from it in one private network, plus a load balancer for the API.
3. `talosctl gen config ia https://<lb-ip>:6443 --config-patch @patch.yaml`, apply to each node, `talosctl bootstrap`.
4. Install Cilium (with `gatewayAPI.enabled=true`), the Hetzner CSI driver, cert-manager, the CloudNativePG operator with
   its barman-cloud plugin, and Flux (`flux bootstrap github` pointed at this repository).
5. Create the Hetzner Object Storage buckets `internetadventurer` and `internetadventurer-backup`, one access key each.
