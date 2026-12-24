#!/usr/bin/env bash
# Build and start the app container. Config comes from services/app.env.
# Start Postgres first: ./services/postgres.sh
set -e
cd "$(dirname "$0")/.."

docker network create di-net 2>/dev/null || true

docker build -t di-inventory-app .

docker stop di-inventory 2>/dev/null || true
docker rm di-inventory 2>/dev/null || true

docker run -d \
  --name di-inventory \
  --network di-net \
  --env-file services/app.env \
  -p 3000:3000 \
  di-inventory-app

echo "App started on http://localhost:3000"
