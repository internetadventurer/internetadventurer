# @purpose Example GKE Standard cluster for Internet Adventurer: a regional cluster with Workload Identity, the Gateway API and one autoscaled pool.
# @why  GKE Standard keeps control over nodes (CloudNativePG wants stable volumes and anti-affinity); the Gateway API controller brings managed certificates.
variable "project" { type = string }
variable "region" {
  type    = string
  default = "us-east4" # Virginia, near the current Vercel iad1 region
}

resource "google_container_cluster" "ia" {
  name                     = "internetadventurer"
  project                  = var.project
  location                 = var.region
  remove_default_node_pool = true
  initial_node_count       = 1
  release_channel { channel = "REGULAR" }
  workload_identity_config { workload_pool = "${var.project}.svc.id.goog" }
  gateway_api_config { channel = "CHANNEL_STANDARD" }
  deletion_protection = true
}

resource "google_container_node_pool" "main" {
  name     = "main"
  project  = var.project
  location = var.region
  cluster  = google_container_cluster.ia.name
  autoscaling {
    min_node_count = 1
    max_node_count = 3
  }
  node_config {
    machine_type = "e2-standard-2"
    disk_size_gb = 50
    workload_metadata_config { mode = "GKE_METADATA" }
    oauth_scopes = ["https://www.googleapis.com/auth/cloud-platform"]
  }
}

# The two buckets on Cloud Storage; the app reaches them through the S3 interoperability API with HMAC keys (one per bucket).
resource "google_storage_bucket" "primary" {
  name                        = "internetadventurer"
  project                     = var.project
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
}
resource "google_storage_bucket" "backup" {
  name                        = "internetadventurer-backup"
  project                     = var.project
  location                    = var.region
  storage_class               = "NEARLINE" # the Infrequent Access equivalent
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
}
