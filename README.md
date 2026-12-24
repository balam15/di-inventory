# DI Inventory v1.2

Dashboard inventory **Digital Infrastructure** — port dari prototipe single-file
`DI-Inventory-v1.2.html` ke aplikasi full-stack yang nyata, dengan tampilan yang
**sama persis** tapi data tersimpan di PostgreSQL.

## Stack

| Layer     | Teknologi                                              |
|-----------|--------------------------------------------------------|
| Frontend  | Next.js 16 (App Router) + React 19 + TypeScript        |
| Backend   | Next.js Route Handlers (`src/app/api/**`)              |
| ORM       | Prisma 6                                               |
| Runtime   | **Dua container Docker** (app + Postgres) di satu network `di-net` (`docker run`, **bukan** compose) |
| Database  | PostgreSQL 16 (container `di-postgres`, port host 5433) |
| Diagram   | draw.io asli (Apache-2.0) **di-vendor** ke `public/drawio/`, di-embed dari origin app sendiri — tanpa container/port terpisah |
| Auth      | Login sendiri (scrypt + signed httpOnly cookie) + LDAP     |
| Integrasi | LDAP/AD (`ldapts`), SMTP (`nodemailer`), S3 (`@aws-sdk/client-s3`) |
| Styling   | CSS asli dari HTML, di-port verbatim ke `globals.css`  |

UI dibangun ulang sebagai satu client component interaktif (`AppShell`) yang
meniru perilaku SPA aslinya: semua data di-fetch sekali saat load, lalu
filter/sort/paginate/charts dihitung di memori — jadi terasa native & instan.

## Cara menjalankan

Cukup satu perintah (butuh **Docker Desktop** sudah jalan):

```bash
./scripts/start.sh
```

Script itu akan:
1. Pastikan `.env` + `APP_SECRET` ada (auto-generate kalau belum).
2. Cek Docker, buat network `di-net` + volume `di-pgdata`, jalankan Postgres `di-postgres`.
3. **Build image app** (`di-inventory-app`) dari `Dockerfile`, lalu jalankan
   container **`di-inventory`** di network yang sama (port host `3000`).
4. Di dalam container: `prisma db push` (sync schema) + bikin admin default
   (`admin` / `admin123`) kalau belum ada akun, lalu `next start`.
5. Buka <http://localhost:3000> → diarahkan ke halaman **login**.

Jadi **dua container Docker** (app + Postgres) di network `di-net`. Editor
draw.io ikut di dalam app (file statis di `public/drawio/`), jadi nggak ada
container atau port tambahan. Postgres di-publish ke host `localhost:5433`.

Database mulai **kosong** (tidak ada data dummy). Admin bikin user lain dari menu
**Users**, atau aktifkan **LDAP** di Settings supaya orang login pakai akun direktori.

> **Ganti kode?** Container-nya pakai production build, jadi jalankan lagi
> `./scripts/start.sh` (otomatis rebuild image). Buat ngoding cepat dengan hot
> reload, pakai `./scripts/start.sh --dev` (app jalan di host, Postgres tetap di Docker).

### Login

Default admin: **`admin` / `admin123`** (ganti segera dari menu Users).
Set kredensial sendiri saat bikin fresh:

```bash
ADMIN_USERNAME=admin ADMIN_PASSWORD='MyStrongPass' ./scripts/start.sh --fresh
```

### Opsi script

```bash
./scripts/start.sh --dev       # app jalan di host (hot reload), Postgres di Docker
./scripts/start.sh --fresh     # hapus SEMUA data + buat 1 admin (mulai dari nol)
./scripts/start.sh --sample    # muat dataset contoh (~522 server, demo)
./scripts/start.sh --rebuild   # rebuild image app tanpa cache
./scripts/start.sh --reset     # hancurkan container+volume Postgres, mulai bersih
./scripts/start.sh --db-only   # cuma nyalain Postgres, nggak jalanin app
./scripts/stop.sh              # stop container app + Postgres
./scripts/stop.sh --remove     # stop + hapus container (volume tetap aman)
```

## Autentikasi & integrasi

- **Login lokal:** password di-hash dengan scrypt (salt acak per user); sesi =
  cookie `httpOnly` yang ditandatangani HMAC (`APP_SECRET`), masa aktif 12 jam.
- **LDAP / Active Directory:** aktifkan di **Settings → LDAP**. Saat login, kalau
  password lokal tidak cocok, sistem bind ke direktori; user LDAP baru otomatis
  dibuat dengan role default yang dipilih. Ada tombol **Test connection**.
- **SMTP:** **Settings → SMTP** untuk relay email + tombol **Verify** dan **Send
  test email**.
- **S3:** **Settings → S3** (AWS atau S3-compatible/MinIO). Kalau enabled, upload
  file sertifikat SSL (CERT/KEY/CSR) di modul SSL langsung masuk ke bucket privat.
- **Inventory Diagram:** editor **draw.io asli** (web app-nya di-vendor ke
  `public/drawio/`, Apache-2.0) di-embed dari origin app sendiri (`/drawio`).
  Menggambar langsung di app; XML diagram **auto-save** ke PostgreSQL. Data
  diagram tidak keluar ke internet dan tidak butuh container/port terpisah.
  Bisa diarahkan ke draw.io eksternal lewat env build `NEXT_PUBLIC_DRAWIO_URL`.
- **Rahasia aman:** bind password LDAP, password SMTP, dan secret key S3
  dienkripsi **AES-256-GCM** saat disimpan dan **tidak pernah** dikirim balik ke
  browser (API cuma kasih flag `configured`). Kosongkan field = pakai yang lama.
- **RBAC** (dipaksa di server tiap request): Admin (semua) · Editor (CRUD
  inventory + upload) · Viewer (read-only).

## Struktur data

Tiap record disimpan dengan kolom terindeks yang "dipromosikan" (app, env, host,
status, dll) **plus** kolom `data` JSONB yang menyimpan bentuk asli record apa
adanya — supaya fleksibel dan tidak kehilangan field.

Model: `Server`, `License`, `Ssl`, `Proxy` (JSONB), `User` (dengan
`passwordHash`/`source`), `Diagram`, `Config`.

Kondisi awal: inventory **kosong**, hanya 1 akun admin + config default.
Dataset contoh (~522 server dll) opsional via `--sample`.

## Struktur proyek

```
Dockerfile           # image produksi app (multi-stage; Prisma + next build)
.dockerignore
public/
  drawio/            # web app draw.io asli (Apache-2.0), di-serve di /drawio
prisma/
  schema.prisma      # model Prisma
  data.json          # dataset contoh (304KB) dari HTML — dipakai --sample
  seed.ts            # loader dataset contoh (demo)
  fresh.ts           # wipe semua + buat 1 admin (mulai dari nol)
  ensure-admin.ts    # bootstrap non-destruktif (dipakai entrypoint container)
scripts/
  start.sh           # one-shot start (network + Postgres + build + run app)
  stop.sh            # stop container app + Postgres
  docker-entrypoint.sh # di dalam container: db push + ensure admin + next start
src/
  app/
    globals.css      # CSS asli, verbatim (+ sedikit CSS login, additive)
    layout.tsx, page.tsx (guard sesi), login/page.tsx
    api/**           # Route Handlers: auth, [kind] CRUD, users, config,
                     #   diagrams, settings/[target]/test, s3/upload
  components/
    AppShell.tsx     # SPA utama (semua menu + state)
    LoginForm.tsx    # halaman login
    Diagram.tsx      # viewer Draw.io (.drawio/mxfile → SVG)
    common.tsx       # Pill, Stat, Charts, dll
  lib/
    prisma.ts, repo.ts, model.ts, api.ts, icons.tsx
    auth.ts          # sesi + guard RBAC
    crypto.ts        # scrypt (password), HMAC (sesi), AES-GCM (secret)
    config.ts        # load/save config + mask/enkripsi secret
    ldap.ts, mailer.ts, s3.ts   # integrasi nyata
```

## Perintah lain

```bash
npm run dev          # dev server (Postgres harus sudah jalan)
npm run build        # production build
npm run lint         # eslint
npm run db:fresh     # wipe semua + buat admin (pakai env ADMIN_USERNAME/ADMIN_PASSWORD)
npm run db:seed      # muat dataset contoh (demo)
```

## Catatan

- Port Postgres sengaja **5433** (bukan 5432) biar nggak bentrok dengan Postgres
  lokal lain. Ubah di `scripts/start.sh` dan `.env` kalau perlu.
- `.env`: `DATABASE_URL` + `APP_SECRET` (wajib; auto-generate oleh `start.sh`).
  Jangan commit `.env`. Contoh di `.env.example`.
- `public/drawio/` berisi web app **draw.io** (diagrams.net) yang di-vendor,
  lisensi **Apache-2.0** — milik JGraph Ltd. Dipakai apa adanya sebagai file
  statis (~136 MB). Untuk update, ganti isi folder itu dengan rilis draw.io baru.
