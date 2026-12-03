#!/usr/bin/env bash
# Set up Internet Adventurer for development on macOS or Ubuntu, from a fresh clone, in one go:
#   gh repo clone internetadventurer/internetadventurer && cd internetadventurer && mise run setup
#
# What it does (each step is skipped when already done, so it is safe to run again):
#   1. system tools: Homebrew (macOS) or apt (Ubuntu) for git, gh, curl and a container runtime (OrbStack on macOS,
#      Docker Engine on Ubuntu), then mise
#   2. the toolchain pinned in mise.toml: Node 26, Python 3.14, uv, the Vercel and GitHub CLIs
#   3. the workspace packages (pnpm, from the repository root) and Playwright's Chromium for the browser tests
#   4. local services in containers (compose.yaml): Postgres 18 and an S3 store with both buckets
#   5. .env with fresh local secrets (kept if it exists), then the database migrations
#   6. the doctor (scripts/doctor.ts): anything still missing, and the command that fixes it
# Options: --no-system (skip step 1), --no-browser (skip Playwright), --no-services (use your own Postgres: set DATABASE_URL first),
#          --check (say what would run, change nothing).
set -euo pipefail
cd "$(dirname "$0")/.."

SYSTEM=1 BROWSER=1 SERVICES=1 CHECK=0
for a in "$@"; do case "$a" in
  --no-system) SYSTEM=0 ;; --no-browser) BROWSER=0 ;; --no-services) SERVICES=0 ;; --check) CHECK=1 ;;
  -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
  *) echo "unknown option: $a (try --help)" >&2; exit 2 ;;
esac; done

bold() { printf '\n\033[1;32m▸ %s\033[0m\n' "$*"; }
run() { if [ "$CHECK" = 1 ]; then printf '  would run: %s\n' "$*"; else "$@"; fi; }
have() { command -v "$1" >/dev/null 2>&1; }
OS="$(uname -s)"
if [ "$OS" = Linux ] && [ -r /etc/os-release ]; then . /etc/os-release; DISTRO="${ID:-linux}"; else DISTRO="$OS"; fi
case "$DISTRO" in Darwin|ubuntu|debian) ;; *) echo "Supported: macOS, Ubuntu and Debian. On $DISTRO install git, gh, mise and Docker yourself, then run with --no-system." >&2; [ "$SYSTEM" = 1 ] && exit 1 ;; esac

# ---------------------------------------------------------------------------------------------- 1. system ---
if [ "$SYSTEM" = 1 ]; then
  bold "System tools ($DISTRO)"
  if [ "$DISTRO" = Darwin ]; then
    have brew || run /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    [ -x /opt/homebrew/bin/brew ] && eval "$(/opt/homebrew/bin/brew shellenv)"
    for p in git gh mise; do have "$p" || run brew install "$p"; done
    have docker || run brew install --cask orbstack   # a light Docker runtime for macOS (Docker Desktop works too)
  else
    run sudo apt-get update -qq
    run sudo apt-get install -y -qq git curl ca-certificates gnupg build-essential
    have gh || run sudo apt-get install -y -qq gh
    have docker || run sudo apt-get install -y -qq docker.io docker-compose-v2
    if have docker && ! docker info >/dev/null 2>&1 && ! id -nG | grep -qw docker; then
      run sudo usermod -aG docker "$USER"; echo "  added you to the docker group: log out and back in (or run: newgrp docker), then run this again"
    fi
    have mise || run sh -c 'curl -fsSL https://mise.run | sh'
    export PATH="$HOME/.local/bin:$PATH"
  fi
fi

# -------------------------------------------------------------------------------------------- 2. toolchain ---
bold "Toolchain (mise.toml: Node 26, Python 3.14, uv, Vercel CLI, gh)"
if have mise; then
  run mise trust --quiet
  run mise install
  [ "$CHECK" = 1 ] || eval "$(mise env -s bash)"
else
  echo "  mise isn't installed: install Node $(cat ../../.node-version) and pnpm yourself, or run without --no-system"
fi

# ------------------------------------------------------------------------------------------- 3. packages ---
bold "Packages"
run sh -c 'cd ../.. && pnpm install --frozen-lockfile'   # every package in the workspace, one lockfile
if [ "$BROWSER" = 1 ]; then
  if [ "$DISTRO" = Darwin ]; then run pnpm exec playwright install chromium; else run pnpm exec playwright install --with-deps chromium; fi
fi

# ------------------------------------------------------------------------------------------- 4. services ---
if [ "$SERVICES" = 0 ]; then
  bold "Local services: skipped (--no-services); using DATABASE_URL=${DATABASE_URL:-<from .env>}"
else
bold "Local services in containers (Postgres 18 on :${IA_DB_PORT:-5433}, S3 on :${IA_S3_PORT:-9000}, console on :${IA_S3_CONSOLE_PORT:-9001})"
if ! docker info >/dev/null 2>&1; then
  echo "  Docker isn't running: start OrbStack or Docker Desktop (macOS) or the docker service (Ubuntu: sudo systemctl start docker), then run this again." >&2
  [ "$CHECK" = 1 ] || exit 1
fi
run docker compose up -d --wait db storage
run docker compose run --rm buckets >/dev/null
fi

# ------------------------------------------------------------------------------------------- 5. settings ---
bold "Settings (.env) and the database"
if [ -f .env ]; then
  echo "  .env exists: kept as is"
elif [ "$CHECK" = 1 ]; then
  echo "  would write .env with fresh local secrets"
else
  secret() { node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))'; }
  cat > .env <<ENV
# Local development: written by scripts/setup.sh. Keys only; everything else is set in Admin › Settings.
# Fill in the Foursquare app's id and secret (https://foursquare.com/developers/home), with the redirect URI
# http://localhost:8000/api/v1/integrations/swarm/callback. The full list: docs/environment.md
DATABASE_URL=${DATABASE_URL:-postgresql://postgres@127.0.0.1:${IA_DB_PORT:-5433}/ia_dev}
BETTER_AUTH_URL=http://localhost:8000
BETTER_AUTH_SECRET=$(secret)
CRON_SECRET=$(secret)
OWNER_EMAIL=$(git config user.email || true)
FOURSQUARE_CLIENT_ID=
FOURSQUARE_CLIENT_SECRET=
# local S3 (compose.yaml): the storage defaults until Admin › Backups › Storage is saved
S3_ENDPOINT=${S3_ENDPOINT:-http://127.0.0.1:${IA_S3_PORT:-9000}}
S3_BUCKET=internetadventurer
S3_REGION=us-east-1
S3_ACCESS_KEY_ID=ia-local
S3_SECRET_ACCESS_KEY=ia-local-secret
BACKUP_S3_ACCESS_KEY_ID=ia-local
BACKUP_S3_SECRET_ACCESS_KEY=ia-local-secret
ENV
  echo "  wrote .env (add your Foursquare app's id and secret to sign in)"
fi
if [ "$CHECK" = 1 ]; then echo "  would run: pnpm run db:migrate"; else set -a; . ./.env; set +a; pnpm run -s db:migrate; fi

bold "Checking"
if [ "$CHECK" = 1 ]; then echo "  would run: pnpm exec tsx scripts/doctor.ts"; else pnpm exec tsx scripts/doctor.ts || true; fi

bold "Ready"
cat <<'DONE'
  mise run demo           the whole site with a demo member and stand-ins for every service: http://localhost:8090
  mise run dev            the site on http://localhost:8000 (hot reload), signing in with your own Foursquare app
  mise run check          every check that gates a deploy
  mise tasks              every task, with what it does
  Docs: README.md, then docs/development.md (at the repository root)
DONE
