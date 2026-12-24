#!/usr/bin/env sh
# Runs inside the app container on start: sync schema, ensure an admin, serve.
set -e

echo "▶ Waiting for the database…"
i=0
until npx prisma db push --skip-generate >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -ge 30 ]; then
    echo "Database not reachable after 30 tries — giving up." >&2
    npx prisma db push --skip-generate # print the real error
    exit 1
  fi
  sleep 2
done
echo "▶ Schema in sync."

echo "▶ Ensuring an admin account exists…"
node_modules/.bin/tsx prisma/ensure-admin.ts

echo "▶ Importing bundled server inventory (only if the table is empty)…"
node_modules/.bin/tsx prisma/import-master.ts || echo "  (import skipped)"

echo "▶ Starting DI Inventory on :${PORT:-3000}"
exec npm run start
