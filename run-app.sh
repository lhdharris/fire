#!/usr/bin/env bash
# Run the desktop app from this folder, without packaging it (for testing).
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
./make-app.sh stage
FIRE_DEBUG="${FIRE_DEBUG:-1}" exec desktop/node_modules/.bin/electron desktop/stage "$@"
