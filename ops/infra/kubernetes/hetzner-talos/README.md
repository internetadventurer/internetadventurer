# Talos on Hetzner Cloud

1. Once, and kept between drills: upload the Talos image to Hetzner (`hcloud-upload-image` with the Talos factory image for
   `hcloud-amd64`) and keep the snapshot id in the vault item `internetadventurer infra` (`TF_VAR_talos_image_id`).
2. `tofu -chdir=ops/infra/hetzner apply -var active=true -var 'admin_cidrs=["<your address>/32"]'`: three Talos nodes (each a control
   plane that also runs workloads), a private network, a firewall and the web load balancer.
3. `talosctl gen config ia https://<first node_ipv4>:6443 --config-patch @patch.yaml`, apply to each node, `talosctl bootstrap`.
4. Install Cilium (with `gatewayAPI.enabled=true`), the Hetzner CSI driver, cert-manager, the CloudNativePG operator with
   its barman-cloud plugin, and Flux (`flux bootstrap github` pointed at this repository).
5. Nothing to create for storage: the cluster uses the same R2 buckets and tokens as Vercel (`S3_*`, `BACKUP_S3_*` in the SOPS secret).
6. Done with it (a drill, or failing back): `tofu -chdir=ops/infra/hetzner apply -var active=false` deletes everything but the image.
