#!/usr/bin/env bash
# Build and start the app container. Config is passed inline with -e flags.
# Start Postgres first: ./services/postgres.sh
set -e
cd "$(dirname "$0")/.."

# ---- config (keep in sync with services/postgres.sh) -----------------------
DB_USER="di"
DB_PASS="di_password"
DB_NAME="di_inventory"
DATABASE_URL="postgresql://${DB_USER}:${DB_PASS}@di-postgres:5432/${DB_NAME}?schema=public"

# APP_SECRET signs sessions + encrypts stored secrets. Read it from .env,
# generating one on first run so it stays stable across restarts.
[ -f .env ] || cp .env.example .env
if ! grep -q '^APP_SECRET=' .env || grep -q 'change-me-to-a-long-random-string' .env; then
  grep -v '^APP_SECRET=' .env > .env.tmp 2>/dev/null && mv .env.tmp .env || true
  printf 'APP_SECRET="%s"\n' "$(openssl rand -hex 32)" >> .env
fi
APP_SECRET="$(grep -E '^APP_SECRET=' .env | head -1 | cut -d= -f2- | tr -d '"')"

docker network create di-net 2>/dev/null || true

docker build -t di-inventory-app .

docker stop di-inventory 2>/dev/null || true
docker rm di-inventory 2>/dev/null || true

docker run -d \
  --name di-inventory \
  --network di-net \
  -e DATABASE_URL="$DATABASE_URL" \
  -e APP_SECRET="$APP_SECRET" \
  -e ADMIN_USERNAME="${ADMIN_USERNAME:-}" \
  -e ADMIN_PASSWORD="${ADMIN_PASSWORD:-}" \
  -e ADMIN_NAME="${ADMIN_NAME:-}" \
  -p 3000:3000 \
  di-inventory-app

echo "App started on http://localhost:3000"
