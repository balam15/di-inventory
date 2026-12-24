# services/ — per-service scripts

Each service is its own Docker container (no docker-compose). Config lives in
`.env` files that are mounted into the containers with `--env-file`.

| Service    | Script        | Config          | Container      | Port |
|------------|---------------|-----------------|----------------|------|
| PostgreSQL | `postgres.sh` | `postgres.env`  | `di-postgres`  | 5433 |
| App (Next) | `app.sh`      | `app.env`       | `di-inventory` | 3000 |

## Run

```bash
./services/postgres.sh      # 1) start the database
./services/app.sh           # 2) build + start the app
```

Each script just does `docker stop` → `docker rm` → `docker run -d`, so running
it again restarts that service cleanly. Postgres data is kept in the `di-pgdata`
volume; the app creates the schema + admin on start (via its entrypoint).

## Config
Edit the `.env` files to change credentials/URL. `app.env` holds `APP_SECRET`
(session secret) and the `DATABASE_URL` that points at the `di-postgres`
container on the `di-net` network — keep it local (it contains a secret).

Stop a service with `docker stop di-postgres` / `docker stop di-inventory`.
