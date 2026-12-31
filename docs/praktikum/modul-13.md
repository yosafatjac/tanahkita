# Dokumen Teknis Modul 13 — Container, Deployment, dan CI/CD

* **Nama / NIM:** Yosafat Jacobus / `105224016`
* **Repositori:** [https://github.com/yosafatjac/tanahkita](https://github.com/yosafatjac/tanahkita)
* **URL produksi (HTTPS):** [https://tanahkita-mu.vercel.app](https://tanahkita-mu.vercel.app)
* **Tautan run CI terakhir:** [https://github.com/yosafatjac/tanahkita/actions/runs/52566173517](https://github.com/yosafatjac/tanahkita/actions/runs/52566173517) *(hijau pada merge `main` `b212277`)*

---

## 1. Konfigurasi dan Secrets

### A. Tabel *Environment Variables* per Lingkungan (Tanpa Nilai Rahasia)
| Nama Variabel | Kegunaan | Rahasia? | Lokal (Pengembangan) | CI (GitHub Actions) | Produksi (Vercel + Neon) |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `DATABASE_URL` | Koneksi runtime `@prisma/adapter-pg` ke PostgreSQL 18 | **Ya** | `.env` (`produk`), `.env.test` (`produk_uji`) | `ci.yml` tingkat job (`postgres:18` `produk_uji`) | Integrasi Neon di Vercel (URL *pooled*) |
| `DATABASE_URL_UNPOOLED` | Koneksi langsung untuk `prisma migrate deploy` (`prisma.config.ts`) | **Ya** | Tidak dipakai | Tidak dipakai | Integrasi Neon di Vercel (URL *unpooled*) |
| `BETTER_AUTH_SECRET` | Penandatanganan sesi Better Auth | **Ya** | `.env` / `.env.local` | Secret `AUTH_SECRET_CI` | Vercel Secret baru (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | Base URL callback & cookie autentikasi | Tidak | `http://localhost:3000` (E2E: `3100`) | `http://localhost:3100` | `https://tanahkita-mu.vercel.app` |
| `POSTGRES_PASSWORD` | Password DB container pada `compose.yaml` | **Ya** | `.env` | `uji` (service container sementara) | Tidak dipakai (dikelola Neon) |
| `CUACA_API_URL` | Endpoint Open-Meteo pada `/katalog` | Tidak | `.env` (aktif) / `.env.test` (offline) | `https://api.open-meteo.invalid/v1/forecast` | `https://api.open-meteo.com/v1/forecast` |
| `CUACA_API_KEY` | Kunci opsional API cuaca | **Ya** | Kosong | Tidak dipakai | Kosong |
| `SANDI_UJI` | Sandi akun sintetis `@uji.local` (`seed-uji.ts`) | **Ya** | `.env.test` | Secret `SANDI_UJI` | Tidak dipakai |

### B. Keluaran `git ls-files | grep -E '(^|/)\.env'` & Pemeriksaan `.gitignore`
```text
Pengembangan Aplikasi Web/.env.example
Pengembangan Aplikasi Web/.env.test.example
---IGNORE---
.gitignore:29:.env          Pengembangan Aplikasi Web/.env
.gitignore:31:.env.docker   Pengembangan Aplikasi Web/.env.docker
.gitignore:33:.env.test     Pengembangan Aplikasi Web/.env.test
```
Tidak ada berkas `.env`, `.env.local`, `.env.docker`, maupun `.env.test` yang terlacak Git.

---

## 2. Container

### A. Tahap `Dockerfile` Multi-stage & Output Standalone
Berkas [Dockerfile](../../Dockerfile) memakai basis `node:24-slim` dalam tiga tahap:
1. **`deps`:** Menyalin hanya `package.json` dan `package-lock.json`, lalu menjalankan `npm ci --ignore-scripts` agar `postinstall` (`prisma generate`) tidak berjalan sebelum folder `prisma/` dan `prisma.config.ts` tersedia.
2. **`builder`:** Menyalin `node_modules` dari `deps` dan kode `Pengembangan Aplikasi Web/`, lalu menjalankan `npx prisma generate && npm run build` dengan variabel tiruan non-rahasia *inline* (`BUILD_STANDALONE=1`). Variabel ini tidak menjadi `ENV` image akhir.
3. **`runner`:** Hanya menyalin `.next/standalone`, `.next/static`, dan `public` dengan kepemilikan `--chown=node:node`, berjalan sebagai pengguna non-root **`node`**, dan menjalankan `CMD ["node", "server.js"]`.

Hasil simulasi build standalone lokal tanpa basis data (`BUILD_STANDALONE=1` + `DATABASE_URL` tiruan):
* Seluruh **`18/18` rute** selesai dikompilasi (`exit 0`).
* `/api/health` bertanda `ƒ (Dynamic)`, sedangkan `/` dan `/katalog` bertanda `◐ (Partial Prerender)` sehingga tidak ada kueri basis data saat build.
* Lokasi server standalone terverifikasi tepat di `.next/standalone/server.js`.

### B. Isi `.dockerignore`
Berkas [`.dockerignore`](../../.dockerignore) mengecualikan `**/node_modules`, `**/.next`, `.git`, `.github`, `.env*` & `**/.env*` (kecuali `!.env.example`), `**/*.key`, `**/*.pem`, `.secrets`, `.lab`, `coverage`, `playwright-report`, `test-results`, `**/playwright/.auth`, `docs`, `Dockerfile`, `compose.yaml`, dan `*.md`.

### C. Ukuran Image, `docker compose ps -a`, dan Uji `/api/health`
* **Hasil `docker image ls`, `docker inspect`, & `docker history` (`2026-12-29`):**
  ```text
  IMAGE                ID             DISK USAGE   CONTENT SIZE
  tanahkita-web:v0.3   b028f7021126        418MB         96.5MB

  $ docker inspect --format '{{.Config.User}}' tanahkita-web:v0.3
  node

  $ docker history --no-trunc tanahkita-web:v0.3 | grep -iE "secret|password" || echo "CLEAN_NO_SECRETS"
  CLEAN_NO_SECRETS
  ```
* **Hasil `docker compose ps -a` (setelah `docker compose up --build -d`):**
  ```text
  NAME                  IMAGE                SERVICE   STATUS                     PORTS
  tanahkita-app         tanahkita-web:v0.3   app       Up 6 seconds (healthy)     127.0.0.1:3000->3000/tcp
  tanahkita-db          postgres:18-alpine   db        Up 13 seconds (healthy)    5432/tcp
  tanahkita-migrate-1   tanahkita-migrate    migrate   Exited (0) 7 seconds ago
  ```
* **Hasil seed & uji `/katalog` dari container:**
  `docker compose run --rm migrate npx prisma db seed` → `Seed selesai: 6 item, 6 ulasan`.
  `curl -sI http://localhost:3000/katalog` → `HTTP/1.1 200 OK` lengkap dengan seluruh 5 header keamanan HTTP (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`).
* **Uji `/api/health` saat DB hidup (`200`), DB dihentikan (`503`), dan DB dipulihkan (`200`):**
  ```text
  # Saat tanahkita-db hidup:
  {"status":"ok","waktu":"2026-12-29T16:12:16.012Z"}
  200

  # Setelah docker compose stop db:
  {"status":"gagal","komponen":"database"}
  503

  # Setelah docker compose start db:
  {"status":"ok","waktu":"2026-12-29T16:12:18.109Z"}
  200
  ```
  Setelah selesai diuji, seluruh container dimatikan bersih dengan `docker compose down` **tanpa opsi `-v`** agar volume `pgdata` tetap utuh.

---

## 3. Migrasi Basis Data

### A. Konfigurasi `prisma.config.ts` & Pemisahan Perintah Migrasi
[prisma.config.ts](../../Pengembangan%20Aplikasi%20Web/prisma.config.ts) memakai:
```ts
url: process.env.DATABASE_URL_UNPOOLED ?? env("DATABASE_URL"),
```
sehingga migrasi di Neon otomatis menggunakan koneksi langsung (*unpooled*), sedangkan lokal/CI/Docker tetap memakai `DATABASE_URL`. Pada [package.json](../../Pengembangan%20Aplikasi%20Web/package.json), skrip `build:vercel` menjalankan `prisma migrate deploy && next build`.

### B. Keluaran `prisma migrate deploy` di Compose & Produksi
* **Compose (`docker compose logs migrate`):**
  ```text
  migrate-1  | Datasource "db": PostgreSQL database "produk", schema "public" at "db:5432"
  migrate-1  | 2 migrations found in prisma/migrations
  migrate-1  | Applying migration `20261030082804_init`
  migrate-1  | Applying migration `20261210182017_auth_dan_pemilik`
  migrate-1  | All migrations have been successfully applied.
  ```
* **Produksi (Vercel + Neon — deployment `7VKAJVJ6G`, commit `b212277`):**
  ```text
  17:50:38.011  > tanahkita@0.2.0 build:vercel
  17:50:38.011  > prisma migrate deploy && next build
  17:50:38.907  Loaded Prisma config from prisma.config.ts.
  17:50:39.065  Prisma schema loaded from prisma/schema.prisma.
  17:50:39.083  Datasource "db": PostgreSQL database "neondb", schema "public" at "[REDACTED]"
  17:50:39.722  2 migrations found in prisma/migrations
  17:50:39.842  No pending migrations to apply.
  ```
  *(Dua migrasi awal diterapkan pada Neon `neondb` saat build pertama; pada redeploy final `7VKAJVJ6G` Prisma mengonfirmasi `No pending migrations to apply.` lalu `next build` dan `Deploy` selesai dengan status **Ready**.)*

### C. Alasan Tidak Memakai `migrate dev` atau `db push` di Produksi
Produksi tidak boleh di-reset dan setiap perubahan skema harus terekam dalam riwayat migrasi Git. `prisma migrate dev` dapat memicu reset interaktif yang menghapus data, sedangkan `prisma db push` tidak menciptakan riwayat migrasi sehingga sulit diaudit dan di-*rollback*. Hanya `prisma migrate deploy` yang aman untuk menerapkan migrasi yang sudah di-commit.

---

## 4. Continuous Integration

### A. Konfigurasi `.github/workflows/ci.yml`
Workflow [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) berjalan pada `push` ke `main` dan setiap `pull_request` dengan `permissions: { contents: read }`, menggunakan `services.postgres` (`postgres:18` `produk_uji` dengan `--health-cmd pg_isready`), dan `defaults.run.working-directory: "Pengembangan Aplikasi Web"`.

Urutan langkah disusun dari cepat ke lambat (*fail-fast*):
1. `actions/checkout@v7` & `actions/setup-node@v7` (Node 24, cache npm)
2. `npm ci` (memvalidasi sinkronisasi lockfile sekaligus menjalankan `postinstall: prisma generate`)
3. `npm run lint && npm run typecheck` (galat gaya/tipe tertangkap paling awal)
4. `npx prisma migrate deploy` (menguji migrasi pada `postgres:18` bersih)
5. `npm run test:run` (seluruh unit & integration test Vitest)
6. `npx tsx prisma/seed-uji.ts` (seed data sintetis `9001`/`9002`)
7. `npm run build` (kompilasi produksi Next.js)
8. `npx playwright install --with-deps chromium` & `npm run test:e2e`
9. `actions/upload-artifact@v7` (`laporan-playwright`, retensi 7 hari)

### B. Tautan Run Hijau, Run Merah Disengaja, & Branch Protection `main`
* **Run CI Hijau awal (commit `11adb78`, `1m47s`):** [https://github.com/yosafatjac/tanahkita/actions/runs/52562484317](https://github.com/yosafatjac/tanahkita/actions/runs/52562484317) — seluruh langkah (`postgres:18`, `npm ci`, `lint & typecheck`, `prisma migrate deploy`, `test:run`, `seed-uji.ts`, `build`, `playwright test`, dan upload artifact `laporan-playwright`) lulus 100%.
* **Run CI Merah disengaja (commit `ab74586`, `1m1s`):** [https://github.com/yosafatjac/tanahkita/actions/runs/52563762132](https://github.com/yosafatjac/tanahkita/actions/runs/52563762132) — satu baris asersi `src/lib/otorisasi.test.ts` diubah sementara (`["PENGGUNA", "pengguna:lihat", false]` → `true`). Workflow berhenti merah tepat pada langkah `npm run test:run` (`AssertionError: expected false to be true` di baris 22), sehingga langkah `seed-uji.ts`, `build`, dan `test:e2e` dilewati otomatis (*fail-fast*).
* **Perbaikan & Run CI Hijau PR `#21` (commit `b9fbcd6`):** Baris asersi `src/lib/otorisasi.test.ts` dikembalikan ke `false`, diverifikasi hijau secara lokal (`36/36` unit lulus), dan di-push ulang ke PR `#21` → [https://github.com/yosafatjac/tanahkita/actions/runs/52564368104](https://github.com/yosafatjac/tanahkita/actions/runs/52564368104) (**success**).
* **Run CI Hijau pasca-merge `main` (commit `b212277`):** [https://github.com/yosafatjac/tanahkita/actions/runs/52566173517](https://github.com/yosafatjac/tanahkita/actions/runs/52566173517) (**success**).
* **Aturan status check wajib pada cabang `main`:** Ruleset aktif **`Protect main (CI uji)`** (ID `30808654`) di [https://github.com/yosafatjac/tanahkita/rules/30808654](https://github.com/yosafatjac/tanahkita/rules/30808654) — mewajibkan *Pull Request* sebelum merge (`0` approval agar pengembang solo dapat merge saat CI hijau) dan mewajibkan status check **`uji`** lulus.

![Aturan Ruleset Cabang main Mewajibkan Pull Request dan Status Check CI uji](./screenshoot/modul-13/01_ruleset_main_ci_uji.png)

---

## 5. Deployment dan Uji Asap

* **Platform Pilihan:** **Vercel (Hobby)** + **Neon (Free)**.
* **Alasan:** Integrasi native Next.js 16, HTTPS otomatis Let's Encrypt, pengalihan HTTP → HTTPS, injeksi otomatis `DATABASE_URL` (*pooled*) dan `DATABASE_URL_UNPOOLED` (*direct*), serta Neon Free tidak kedaluwarsa 30 hari seperti Postgres gratis Render.
* **Kuota Paket Gratis yang Diawasi:** Neon Free *scale-to-zero* setelah 5 menit tidak aktif (cold start ringan) dan kuota jam komputasi/penyimpanan bulanan; Vercel Hobby khusus non-komersial serta batas *bandwidth* bulanan.
* **Pemisahan Produksi vs Preview:** Mengaktifkan Neon Preview Branching agar migrasi di branch fitur tidak menyentuh database produksi.
* **URL Produksi (HTTPS):** [https://tanahkita-mu.vercel.app](https://tanahkita-mu.vercel.app) *(deployment Vercel `7VKAJVJ6G` dari commit `main` `b212277`, selaras dengan run CI hijau `#52566173517`; inspector: [https://vercel.com/yosafatjac/tanahkita/7VKAJVJ6GjvWi1Sjge8mcC9WM7cF](https://vercel.com/yosafatjac/tanahkita/7VKAJVJ6GjvWi1Sjge8mcC9WM7cF))*
* **Konfigurasi Build Vercel:** **Root Directory** dikosongkan ke root repositori, **Framework Preset** `Next.js`, **Install Command** *override* `cp -R "Pengembangan Aplikasi Web/." . && rm -rf "Pengembangan Aplikasi Web" && npm ci`, dan **Build Command** *override* `npm run build:vercel` (lihat Kendala #6).
* **Keluaran Uji Asap Produksi (`2026-12-31`, baca-saja tanpa suite Playwright penuh):**
  ```text
  # 1. Pengalihan HTTP -> HTTPS
  $ curl -sI "http://tanahkita-mu.vercel.app" | grep -iE "^HTTP|^location"
  HTTP/1.0 308 Permanent Redirect
  Location: https://tanahkita-mu.vercel.app/

  # 2. HTTPS & Header Keamanan
  $ curl -sI "https://tanahkita-mu.vercel.app" | grep -iE "^HTTP|strict-transport-security|content-security-policy|x-content-type-options|x-frame-options|referrer-policy|permissions-policy"
  HTTP/2 200
  content-security-policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://api.open-meteo.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
  permissions-policy: camera=(), microphone=(), geolocation=(), browsing-topics=()
  referrer-policy: strict-origin-when-cross-origin
  strict-transport-security: max-age=63072000; includeSubDomains; preload
  x-content-type-options: nosniff
  x-frame-options: DENY

  # 3. Health Check Produksi
  $ curl -si "https://tanahkita-mu.vercel.app/api/health" | grep -iE "^HTTP|^cache-control|^\{"
  HTTP/2 200
  cache-control: no-store
  {"status":"ok","waktu":"2026-12-31T10:53:53.660Z"}

  # 4. Endpoint Terlindungi Tanpa Sesi (harus 401)
  $ curl -s -o /dev/null -w "POST /api/v1/item -> %{http_code}\n" -X POST "https://tanahkita-mu.vercel.app/api/v1/item"
  POST /api/v1/item -> 401
  $ curl -s -o /dev/null -w "GET /api/v1/pengguna -> %{http_code}\n" "https://tanahkita-mu.vercel.app/api/v1/pengguna"
  GET /api/v1/pengguna -> 401

  # 5. Verifikasi Atribut Cookie Sesi Produksi (nilai token disamarkan)
  HTTP/2 200
  set-cookie: __Secure-better-auth.session_token=[REDACTED]; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Lax
  ```
* **Uji End-to-End Manual di Produksi HTTPS:** Akun rekaan `Pemohon Uji Mimika` (`pemohon.uji@tanahkita.example`, peran `PENGGUNA`, tanpa data pribadi nyata) berhasil didaftarkan lewat `/daftar`, membuat satu item sintetis `#1` (`Wilayah Ulayat Marga Amungme Blok Kwamki Uji`, distrik `Kwamki Narama`, `125 Ha`) lewat `/katalog/tambah`, dan tampil pada cakupan pemilik di `/dasbor`:

![Aplikasi TanahKita Produksi HTTPS dan Verifikasi Dasbor Akun Sintetis dengan Cookie Sesi Bertanda Secure](./screenshoot/modul-13/02_produksi_https_cookie_secure.png)

---

## 6. Kendala dan Penyelesaian

1. **`next build` gagal (`P1010 DatabaseAccessDenied`) saat diuji dengan `DATABASE_URL` tiruan:**
   * *Penyebab:* `src/app/page.tsx` dan `src/components/RingkasanArsip.tsx` memanggil fungsi `daftarItemPublik()` (memakai `"use cache"`) saat *prerender* statis, sehingga gagal ketika tidak ada basis data saat tahap `builder` Docker.
   * *Penyelesaian:* Menambahkan `await connection()` sebelum pemanggilan `daftarItemPublik()` di `src/app/katalog/page.tsx`, `src/components/RingkasanArsip.tsx`, dan komponen async `KartuStatistik` di `src/app/page.tsx` (dibungkus `<Suspense>`). Setelah itu, simulasi build `BUILD_STANDALONE=1` dengan DB tiruan lulus `18/18` rute (`/` dan `/katalog` menjadi `◐ Partial Prerender`).
2. **Penjaga `scripts/cek-db-uji.ts` sebelumnya mewajibkan berkas `.env.test`:**
   * *Penyelesaian:* Memperbarui syarat menjadi `if (!process.env.CI && !existsSync(berkasEnv))` agar tetap mewajibkan `.env.test` di laptop lokal namun dapat berjalan mulus di GitHub Actions CI (yang menyuntikkan `DATABASE_URL` via `env:`), sambil tetap mewajibkan nama DB memuat `_uji` di keduanya.
3. **Konfigurasi `compose.yaml` sebelumnya memakai volume PostgreSQL versi 17 (`/var/lib/postgresql/data`):**
   * *Penyelesaian:* Memperbarui volume ke `/var/lib/postgresql` sesuai ketentuan image resmi `postgres:18-alpine`, menambahkan layanan `migrate` yang menjalankan `prisma migrate deploy` sebelum `app` start, serta menempatkan `proxy` Caddy pada profile opsional `tls-proxy` agar tidak mengganggu `docker compose up` default.
4. **Peringatan `prisma:warn Prisma failed to detect the libssl/openssl version` di container `migrate` (`node:24-slim`):**
   * *Penyebab:* Image minimal Debian `node:24-slim` tidak menyertakan paket `openssl` bawaan, namun migrasi Prisma ORM 7 (`@prisma/adapter-pg` murni JS) tetap berhasil penuh menerapkan `2/2` migrasi (`Exited (0)`).
   * *Tindak Lanjut:* Dicatat sebagai catatan operasional; jika kelak menggunakan *query engine* biner, paket `openssl` dapat dipasang pada tahap `builder`.
5. **Korupsi metadata `containerd` (`bbolt`) saat kabel SSD eksternal terlepas mendadak:**
   * *Penyelesaian:* Menjalankan *Reset to factory defaults* pada Docker Desktop lalu membangun ulang image `tanahkita-web:v0.3` (`418MB`) dan `docker compose up --build -d` secara bersih tanpa memengaruhi basis data PostgreSQL lokal.
6. **Deploy Vercel gagal pada tahap akhir (`A Serverless Function has an invalid name: "'Pengembangan Aplikasi Web/___next_launcher.cjs'". ... must not contain any space`):**
   * *Penyebab:* Tahap `Clone`, `Install` (`prisma generate`), dan `Build` (`prisma migrate deploy` + `next build`) sudah lulus, namun selama **Root Directory** Vercel diisi `Pengembangan Aplikasi Web`, bundler internal `@vercel/next` menamai handler relatif terhadap root repo sehingga mengandung spasi yang ditolak server Serverless Vercel.
   * *Penyelesaian:* Tanpa mengubah nama folder repositori (agar tautan Modul 4–12 dan tag `v0.1`–`v0.3` tetap utuh), **Root Directory** Vercel dikosongkan ke root repositori, **Install Command** di-*override* menjadi `cp -R "Pengembangan Aplikasi Web/." . && rm -rf "Pengembangan Aplikasi Web" && npm ci`, dan **Build Command** di-*override* menjadi `npm run build:vercel`. Redeploy `7VKAJVJ6G` berhasil **Ready** (`1m 6s`) dengan handler `___next_launcher.cjs` tanpa spasi.

---

## 7. Catatan Pemanfaatan AI

Pemanfaatan asisten AI dicatat pada [AI_LOG.md](../../AI_LOG.md):
* **Alat:** Antigravity AI Coding Assistant (Google DeepMind).
* **Bagian yang Dibantu AI:** Membuat endpoint `/api/health`, memperbarui `.env.example`, `.gitignore`, `prisma.config.ts`, `next.config.ts` (`standalone`), `Dockerfile`, `.dockerignore`, `compose.yaml`, `scripts/cek-db-uji.ts`, `playwright.config.ts`, `.github/workflows/ci.yml`, `TUGAS_PENDAHULUAN_MODUL_13.md`, `docs/praktikum/modul-13.md`, serta membantu konfigurasi Vercel (`Install Command` / `Root Directory`) dan pengujian asap HTTPS produksi.
* **Cara Verifikasi Mandiri:**
  1. Menjalankan simulasi build standalone dengan `DATABASE_URL` tiruan (`BUILD_STANDALONE=1`) → `18/18` rute sukses & `.next/standalone/server.js` terverifikasi ada; simulasi `vercel build --prod` lokal → `handler: "___next_launcher.cjs"` tanpa spasi.
  2. Memeriksa `git ls-files | grep -E '(^|/)\.env'` dan `git check-ignore` → hanya `.env.example` dan `.env.test.example` yang terlacak; `docker history` bersih (`CLEAN_NO_SECRETS`).
  3. Memverifikasi Docker Compose nyata: `db` & `app` `healthy`, `migrate` `Exited (0)` (2 migrasi), seed `6 item, 6 ulasan`, `/katalog` `200 OK`, dan `/api/health` `200` → `503` saat `db` dihentikan → `200`.
  4. Memverifikasi GitHub Actions CI (`52562484317` hijau, `52563762132` merah disengaja, `52564368104` hijau perbaikan PR `#21`, `52566173517` hijau pasca-merge `main`) beserta Ruleset aktif `Protect main (CI uji)` (`30808654`).
  5. Memverifikasi deployment produksi Vercel + Neon `7VKAJVJ6G` (`https://tanahkita-mu.vercel.app`) lewat uji asap `curl` (`308` HTTP→HTTPS, 6 header keamanan, `/api/health` `200` `no-store`, `401` tanpa sesi, dan `Set-Cookie` `__Secure-better-auth.session_token` bertanda `HttpOnly; Secure; SameSite=Lax`) serta alur daftar & tambah item sintetis di `/dasbor`.
