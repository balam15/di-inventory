#!/usr/bin/env sh
# Entrypoint for the STANDALONE image. Uses plain Node (no prisma CLI / tsx):
# bootstrap.mjs creates the schema + admin + imports data, then server.js serves.
set -e
node scripts/bootstrap.mjs
echo "▶ Starting DI Inventory (standalone) on :${PORT:-3000}"
exec node server.js
