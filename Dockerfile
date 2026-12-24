# DI Inventory — production image for the Next.js app.
# Postgres runs in its own container (see scripts/start.sh); this image is the app.

# ---- base: Debian slim + OpenSSL (Prisma needs it) --------------------------
FROM node:22-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- build: install all deps, generate Prisma client, build Next ------------
FROM base AS build
COPY package.json package-lock.json* ./
RUN npm ci
COPY . .
RUN mkdir -p public \
  && npx prisma generate \
  && npm run build

# ---- runner: the final image ------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app

# App + everything the entrypoint needs (prisma CLI, tsx, schema, scripts).
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/next.config.ts ./next.config.ts
COPY --from=build /app/tsconfig.json ./tsconfig.json
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/src ./src
COPY --from=build /app/scripts ./scripts
RUN chmod +x scripts/*.sh

EXPOSE 3000
ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
