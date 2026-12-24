# services/ — per-service scripts

Each service is its own Docker container (no docker-compose). Config is passed
inline to `docker run` with `-e` flags.

| Service    | Script        | Container      | Port |
|------------|---------------|----------------|------|
| PostgreSQL | `postgres.sh` | `di-postgres`  | 5433 |
| App (Next) | `app.sh`      | `di-inventory` | 3000 |

## Run

```bash
./services/postgres.sh      # 1) start the database
./services/app.sh           # 2) build + start the app
```

Each script just does `docker stop` → `docker rm` → `docker run -d`, so running
it again restarts that service cleanly. Postgres data is kept in the `di-pgdata`
volume; the app creates the schema + admin on start (via its entrypoint).

## Config
`postgres.sh` sets `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` with
`-e` flags; edit the `DB_USER` / `DB_PASS` / `DB_NAME` variables at the top to
change them. `app.sh` passes `DATABASE_URL` (pointing at the `di-postgres`
container on the `di-net` network) and `APP_SECRET` the same way — keep those
two in sync. `APP_SECRET` is read from `.env` and generated on first run.

Stop a service with `docker stop di-postgres` / `docker stop di-inventory`.
