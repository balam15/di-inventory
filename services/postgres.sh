#!/usr/bin/env bash
# Start the PostgreSQL container. Config comes from services/postgres.env.
set -e
cd "$(dirname "$0")/.."

docker network create di-net 2>/dev/null || true

docker stop di-postgres 2>/dev/null || true
docker rm di-postgres 2>/dev/null || true

docker run -d \
  --name di-postgres \
  --network di-net \
  --env-file services/postgres.env \
  -p 5433:5432 \
  -v di-pgdata:/var/lib/postgresql/data \
  postgres:16-alpine

echo "Postgres started on localhost:5433"
