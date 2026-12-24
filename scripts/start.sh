#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# DI Inventory — one-shot start script. Docker for BOTH Postgres and the app,
# wired on a user-defined network. No docker-compose.
#
#   ./scripts/start.sh            build + run the app container (+ Postgres)
#   ./scripts/start.sh --dev      run the app on the host (npm run dev), Postgres in Docker
#   ./scripts/start.sh --fresh    wipe ALL data and (re)create a single admin
#   ./scripts/start.sh --sample   load the demo sample dataset (~522 servers)
#   ./scripts/start.sh --rebuild  force a clean rebuild of the app image
#   ./scripts/start.sh --reset    destroy Postgres container + volume, then start clean
#   ./scripts/start.sh --db-only  only start Postgres, don't start the app
#
# Admin credentials for --fresh / first run come from env (defaults in brackets):
#   ADMIN_USERNAME [admin]  ADMIN_PASSWORD [admin123]  ADMIN_NAME [Administrator]
# ---------------------------------------------------------------------------
set -euo pipefail

# ---- config ----------------------------------------------------------------
CONTAINER="di-postgres"
VOLUME="di-pgdata"
IMAGE="postgres:16-alpine"
HOST_PORT="5433"
DB_NAME="di_inventory"
DB_USER="di"
DB_PASS="di_password"

NETWORK="di-net"
APP_CONTAINER="di-inventory"
APP_IMAGE="di-inventory-app"
APP_PORT="3000"
DB_URL_CONTAINER="postgresql://${DB_USER}:${DB_PASS}@${CONTAINER}:5432/${DB_NAME}?schema=public"

cd "$(dirname "$0")/.."

DEV=0
FRESH=0
SAMPLE=0
REBUILD=0
RESET=0
DB_ONLY=0
for arg in "$@"; do
  case "$arg" in
    --dev)     DEV=1 ;;
    --fresh)   FRESH=1 ;;
    --sample)  SAMPLE=1 ;;
    --seed)    SAMPLE=1 ;; # backward-compatible alias
    --rebuild) REBUILD=1 ;;
    --reset)   RESET=1 ;;
    --db-only) DB_ONLY=1 ;;
    *) echo "Unknown option: $arg"; exit 1 ;;
  esac
done

# ---- ensure .env + APP_SECRET ----------------------------------------------
[ -f .env ] || cp .env.example .env
if ! grep -q '^APP_SECRET=' .env || grep -q 'change-me-to-a-long-random-string' .env; then
  grep -v '^APP_SECRET=' .env > .env.tmp 2>/dev/null && mv .env.tmp .env || true
  printf 'APP_SECRET="%s"\n' "$(openssl rand -hex 32)" >> .env
fi
APP_SECRET="$(grep -E '^APP_SECRET=' .env | head -1 | cut -d= -f2- | tr -d '"')"

say() { printf "\033[1;33m▶ %s\033[0m\n" "$1"; }

# ---- docker check ----------------------------------------------------------
if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed. Install Docker Desktop first." >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "Docker is installed but not running. Start Docker Desktop and retry." >&2
  exit 1
fi

# ---- network ---------------------------------------------------------------
docker network inspect "$NETWORK" >/dev/null 2>&1 || {
  say "Creating Docker network $NETWORK"
  docker network create "$NETWORK" >/dev/null
}

# ---- reset -----------------------------------------------------------------
if [ "$RESET" -eq 1 ]; then
  say "Reset requested — removing Postgres container + volume"
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  docker volume rm "$VOLUME" >/dev/null 2>&1 || true
fi

# ---- postgres volume + container -------------------------------------------
docker volume inspect "$VOLUME" >/dev/null 2>&1 || {
  say "Creating Docker volume $VOLUME"
  docker volume create "$VOLUME" >/dev/null
}

if docker ps --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  say "Postgres container '$CONTAINER' already running"
elif docker ps -a --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  say "Starting existing Postgres container '$CONTAINER'"
  docker start "$CONTAINER" >/dev/null
else
  say "Launching Postgres ($IMAGE) on localhost:$HOST_PORT"
  docker run -d \
    --name "$CONTAINER" \
    --network "$NETWORK" \
    -e POSTGRES_USER="$DB_USER" \
    -e POSTGRES_PASSWORD="$DB_PASS" \
    -e POSTGRES_DB="$DB_NAME" \
    -p "${HOST_PORT}:5432" \
    -v "${VOLUME}:/var/lib/postgresql/data" \
    "$IMAGE" >/dev/null
fi

# Make sure Postgres is attached to our network (for pre-existing containers).
if ! docker inspect -f '{{json .NetworkSettings.Networks}}' "$CONTAINER" 2>/dev/null | grep -q "\"$NETWORK\""; then
  say "Attaching '$CONTAINER' to $NETWORK"
  docker network connect "$NETWORK" "$CONTAINER" >/dev/null 2>&1 || true
fi

# ---- wait for readiness ----------------------------------------------------
say "Waiting for Postgres to accept connections…"
for i in $(seq 1 30); do
  if docker exec "$CONTAINER" pg_isready -U "$DB_USER" -d "$DB_NAME" >/dev/null 2>&1; then
    break
  fi
  sleep 1
  if [ "$i" -eq 30 ]; then echo "Postgres did not become ready in time." >&2; exit 1; fi
done
say "Postgres is ready."

if [ "$DB_ONLY" -eq 1 ]; then
  say "Postgres ready at postgresql://${DB_USER}:***@localhost:${HOST_PORT}/${DB_NAME}"
  say "--db-only: not starting the app."
  exit 0
fi

# draw.io editor is bundled into the app's static files (public/drawio) — no
# separate container needed.

# ===========================================================================
#  DEV mode — run the app on the host (hot reload), Postgres in Docker.
# ===========================================================================
if [ "$DEV" -eq 1 ]; then
  [ -d node_modules ] || { say "Installing npm dependencies (first run)…"; npm install; }
  say "Applying Prisma schema (db push)…"
  npx prisma generate >/dev/null
  npx prisma db push --skip-generate
  USERS="$(docker exec "$CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -tAc "SELECT count(*) FROM users" 2>/dev/null | tr -d '[:space:]' || echo 0)"
  if [ "$FRESH" -eq 1 ]; then say "Fresh start — wiping data + creating admin…"; npm run db:fresh
  elif [ "$SAMPLE" -eq 1 ]; then say "Loading the demo sample dataset…"; npm run db:seed
  elif [ "${USERS:-0}" = "0" ]; then say "No accounts — creating default admin (admin / admin123)."; npm run db:fresh
  else say "Database ready ($USERS account(s) present)."; fi
  say "Starting DI Inventory (host dev) at http://localhost:${APP_PORT}"
  npm run dev
  exit 0
fi

# ===========================================================================
#  CONTAINER mode (default) — build and run the app as a Docker container.
# ===========================================================================
if [ "$REBUILD" -eq 1 ]; then
  say "Building app image '$APP_IMAGE' (no cache)…"
  docker build --no-cache -t "$APP_IMAGE" .
else
  say "Building app image '$APP_IMAGE'…"
  docker build -t "$APP_IMAGE" .
fi

# One-off data operations that must not run on every start.
oneoff() {
  docker run --rm --entrypoint sh --network "$NETWORK" \
    -e DATABASE_URL="$DB_URL_CONTAINER" -e APP_SECRET="$APP_SECRET" \
    -e ADMIN_USERNAME="${ADMIN_USERNAME:-}" -e ADMIN_PASSWORD="${ADMIN_PASSWORD:-}" -e ADMIN_NAME="${ADMIN_NAME:-}" \
    "$APP_IMAGE" -c "$1"
}
if [ "$FRESH" -eq 1 ]; then
  say "Fresh start — wiping all data and creating an admin account…"
  oneoff "npx prisma db push --skip-generate && npm run db:fresh"
elif [ "$SAMPLE" -eq 1 ]; then
  say "Loading the demo sample dataset…"
  oneoff "npx prisma db push --skip-generate && npm run db:seed"
fi

# Replace any previous app container.
docker rm -f "$APP_CONTAINER" >/dev/null 2>&1 || true

say "Starting DI Inventory container at http://localhost:${APP_PORT}  (Ctrl-C to stop)"
exec docker run --rm \
  --name "$APP_CONTAINER" \
  --network "$NETWORK" \
  -p "${APP_PORT}:3000" \
  -e DATABASE_URL="$DB_URL_CONTAINER" \
  -e APP_SECRET="$APP_SECRET" \
  -e ADMIN_USERNAME="${ADMIN_USERNAME:-}" \
  -e ADMIN_PASSWORD="${ADMIN_PASSWORD:-}" \
  -e ADMIN_NAME="${ADMIN_NAME:-}" \
  "$APP_IMAGE"
