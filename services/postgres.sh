#!/usr/bin/env bash
# Start the PostgreSQL container. Config is passed inline with -e flags.
set -e
cd "$(dirname "$0")/.."

# ---- config ----------------------------------------------------------------
DB_USER="di"
DB_PASS="di_password"
DB_NAME="di_inventory"

docker network create di-net 2>/dev/null || true

docker stop di-postgres 2>/dev/null || true
docker rm di-postgres 2>/dev/null || true

docker run -d \
  --name di-postgres \
  --network di-net \
  -e POSTGRES_USER="$DB_USER" \
  -e POSTGRES_PASSWORD="$DB_PASS" \
  -e POSTGRES_DB="$DB_NAME" \
  -p 5433:5432 \
  -v di-pgdata:/var/lib/postgresql/data \
  postgres:16-alpine

echo "Postgres started on localhost:5433"
