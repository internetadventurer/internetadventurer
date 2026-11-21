#!/usr/bin/env bash
# Runs once when the dev container is made: mise and the pinned toolchain, then the same setup as a laptop without
# the system and container steps (the services already run beside this container), then the doctor.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v mise >/dev/null || curl -fsSL https://mise.run | sh
export PATH="$HOME/.local/bin:$PATH"
grep -q 'mise activate' ~/.bashrc 2>/dev/null || echo 'eval "$(~/.local/bin/mise activate bash)"' >> ~/.bashrc
grep -q 'mise activate' ~/.zshrc 2>/dev/null || echo 'eval "$(~/.local/bin/mise activate zsh)"' >> ~/.zshrc
./scripts/setup.sh --no-system --no-services
mise exec -- npx tsx scripts/doctor.ts || true
