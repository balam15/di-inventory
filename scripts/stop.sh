#!/usr/bin/env bash
# Stop the DI Inventory containers (Postgres data is preserved in the volume).
#   ./scripts/stop.sh            stop the app + Postgres containers
#   ./scripts/stop.sh --remove   stop and remove them (volume kept)
set -euo pipefail
APP_CONTAINER="di-inventory"
CONTAINER="di-postgres"

for c in "$APP_CONTAINER" "$CONTAINER"; do
  if docker ps --format '{{.Names}}' | grep -qx "$c"; then
    echo "Stopping $c…"
    docker stop "$c" >/dev/null
  fi
done

if [ "${1:-}" = "--remove" ]; then
  docker rm -f "$APP_CONTAINER" "$CONTAINER" >/dev/null 2>&1 || true
  echo "Removed containers (volume di-pgdata kept)."
fi
echo "Done."
