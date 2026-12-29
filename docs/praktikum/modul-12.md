# Dokumen Teknis Modul 12 — Pengujian Otomatis

* **Nama / NIM:** Yosafat Jacobus / `105224016`
* **Repositori:** [https://github.com/yosafatjac/tanahkita](https://github.com/yosafatjac/tanahkita)
* **Produk:** **TanahKita** — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua (Kabupaten Mimika)
* **Tumpukan Uji:** Node.js `v24.21.0`, Vitest `5.1.2`, `@vitest/coverage-v8`, Playwright `1.66.1` (Chromium `161`), Prisma `7.10.1`, PostgreSQL `18`

---

## 1. Strategi Pengujian

### A. Pemetaan Nama Acuan Modul 12 → Implementasi TanahKita
| Acuan Modul 12 | Implementasi di Repo TanahKita | Keterangan |
| :--- | :--- | :--- |
| `lib/skema.ts` | `src/lib/skema.ts` (`skemaItemBaru`, `skemaItemUbah`) | Memakai `z.object(...).strict()` dan `.trim()` sebelum `.min(3)` |
| `lib/otorisasi.ts` | `src/lib/otorisasi.ts` (`boleh`, `cakupanItem`) | 3 peran (`PENGGUNA`, `VERIFIKATOR`, `ADMIN`) & matriks `IZIN` |
| `app/item/aksi.ts` | `src/app/dasbor/actions.ts` (`buatItem`, `hapusItem`) | Server Action terproteksi sesi, RBAC, validasi, & kepemilikan |
| `lib/dal/item.ts` | `src/lib/layanan/item.ts` (`daftarItemMilik`, `ambilItemMilik`, `ubahItemMilik`, `hapusItemMilik`) | Lapisan DAL berkepemilikan (`cakupanItem(p)`) |
| `GET /item/baru` | `GET /dasbor` | Halaman formulir pendaftaran terproteksi (`redirect /masuk`) |
| `GET /api/v1/admin/pengguna` | `GET /api/v1/pengguna` | Endpoint khusus `ADMIN` (`401`/`403`/`200` DTO minimal) |
| `GET /api/v1/item/9002` | `PATCH` & `DELETE /api/v1/item/9002` | Detail `GET` bersifat arsip publik; mutasi dikunci `404` anti-IDOR |

### B. Pemetaan Fitur Inti ke Lapisan Pengujian
| No | Fitur Inti | Unit Test (`--project unit`) | Integration Test (`--project integrasi`) | End-to-End Test (`playwright test`) | Skenario Negatif Utama |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Pendaftaran Wilayah Ulayat** | `src/lib/skema.test.ts` (13 kasus nilai sah, batas, invalid, & `.strict()`), `src/app/dasbor/actions.test.ts` (mock `buatItem`) | `tests/api/item.test.ts` (`POST /api/v1/item` pada `produk_uji`), `tests/aksi/hapus-item.test.ts` | `e2e/item.spec.ts` (login `pengguna1`, isi formulir `/dasbor`, simpan, cek di `/katalog`) | Input di luar batas (`400`), properti asing `pemilikId` (`422`), `POST /api/v1/item` tanpa login (`401`), injeksi `pemilikId` di FormData diabaikan |
| **2** | **Kepemilikan & Kontrol IDOR** | `src/lib/otorisasi.test.ts` (`boleh`, `cakupanItem`), `src/app/dasbor/actions.test.ts` (mock `hapusItem`) | `tests/integrasi/dal-item.test.ts` (`daftarItemMilik`, `ambilItemMilik`, `ubahItemMilik`, `hapusItemMilik` di `produk_uji`), `tests/api/item-id.test.ts` | `e2e/akses.spec.ts` (`pengguna1` menembak `PATCH` & `DELETE /api/v1/item/9002` milik `pengguna2`) | `ambilItemMilik`/`ubahItemMilik` milik orang lain `null`, `hapusItemMilik` `false`, endpoint membalas `404` tanpa membocorkan judul item |
| **3** | **Otorisasi RBAC & Sesi Halaman** | `src/lib/otorisasi.test.ts` (15 baris matriks peran $\times$ izin) | `tests/api/akses-item.test.ts`, `tests/api/keamanan.test.ts` | `e2e/akses.spec.ts` (`/dasbor` tanpa sesi, `pengguna1` ke `/api/v1/pengguna`, kontrol positif `admin`) | `/dasbor` dialihkan ke `/masuk`, tanpa sesi (`401`), peran `PENGGUNA` ke daftar pengguna (`403` tanpa memuat `@uji.local`) |
| **4** | **Pencarian Aman, Cuaca, & Header HTTP** | `—` | `tests/api/keamanan.test.ts` (`?q=%'%20OR%201=1--%20`, header `next.config.ts`), `tests/eksternal/cuaca.test.ts`, `tests/api/cuaca.test.ts` | `e2e/akses.spec.ts` (uji header `GET /` terhadap server `next start` port `3100`) | SQLi `?q=` tidak membocorkan baris (`data: []`), header CSP & `nosniff` wajib ada, `X-Powered-By` harus tidak ada |

### C. Alasan Pemilihan Lapisan untuk Setiap Fitur
1. **Unit Test (lapisan bawah, milidetik):** Dipilih untuk logika murni (`skemaItemBaru`, `skemaItemUbah`, `boleh`, `cakupanItem`) dan **Server Action (`buatItem`, `hapusItem`)** dengan `vi.mock` pada `@/lib/dal`, `@/lib/layanan/item`, dan `next/cache`. Dengan mocking, setiap jalur keputusan teruji tanpa ketergantungan jaringan atau database, dan kesalahan asersi langsung menunjuk baris modul yang salah.
2. **Integration Test (lapisan tengah, ratusan milidetik–detik):** Karena Next.js App Router belum mendukung rendering langsung *async Server Component* di dalam Vitest, logika akses basis data diuji langsung pada fungsi **DAL (`src/lib/layanan/item.ts`)** dan fungsi handler **Route Handler (`/api/v1/*`)** terhadap **PostgreSQL uji nyata (`produk_uji`)** agar perilaku `where: { id, ...cakupanItem(p) }` di mesin SQL benar-benar terbukti.
3. **End-to-End Playwright (lapisan atas, beberapa detik):** Dipilih secara selektif untuk membuktikan keterhubungan utuh UI Client Component (`FormBuatItem`), autentikasi cookie `HttpOnly` Better Auth pada `/masuk`, *async Server Component* (`/dasbor`, `/katalog`), serta bukti tingkat HTTP nyata (redirect `/dasbor`, `401`, `403`, `404`, dan header keamanan `next.config.ts`) di atas build produksi (`next build && next start -p 3100`).

---

## 2. Konfigurasi dan Data Uji

### A. Project Vitest (`unit` dan `integrasi`) & Alasan `fileParallelism: false`
* Berkas konfigurasi [vitest.config.mts](../../Pengembangan%20Aplikasi%20Web/vitest.config.mts) memisahkan dua *project*:
  1. **`unit`**: mencakup `src/{lib,app,components}/**/*.test.{ts,tsx}` tanpa koneksi basis data.
  2. **`integrasi`**: mencakup `tests/**/*.test.ts`, memuat `.env.test` memakai `loadEnv(mode, process.cwd(), "")`, menjalankan `setupFiles: ["./tests/setup-integrasi.ts"]`, dan menyetel **`fileParallelism: false`**.
* **Alasan `fileParallelism: false`:** Kedelapan berkas uji integrasi berbagi satu basis data uji `produk_uji` dan memanggil `bersihkanDb()` / `buatDataUji()` di `beforeEach`. Bila berkas dijalankan paralel dalam banyak worker sekaligus, satu berkas dapat menghapus tabel `User`/`Item` di tengah transaksi berkas lain (memicu galat *foreign key* atau *unique constraint* pada `email`). Dengan `fileParallelism: false`, berkas berjalan bergantian secara aman.

### B. Basis Data Uji `produk_uji`, Penjaga `DATABASE_URL`, Fixture, & Seed Sintetis
* **Pemisahan Lingkungan:** [`.env.test.example`](../../Pengembangan%20Aplikasi%20Web/.env.test.example) di-commit sebagai templat tanpa rahasia; salinan lokal `.env.test` (diabaikan `.gitignore`) mengarahkan `DATABASE_URL` ke **`produk_uji`** pada PostgreSQL 18 dan `BETTER_AUTH_URL` ke **`http://localhost:3100`**, sehingga basis data pengembangan **`produk`** tidak pernah tersentuh.
* **Penjaga (*Guard*) `DATABASE_URL`:** Tiga lapis penjaga aktif mencegah reset/penghapusan menyentuh DB pengembangan: (1) [scripts/cek-db-uji.ts](../../Pengembangan%20Aplikasi%20Web/scripts/cek-db-uji.ts) dijalankan pertama pada `npm run db:uji` (memastikan `.env.test` ada dan nama DB memuat `_uji` tanpa mencetak URL), (2) [tests/setup-integrasi.ts](../../Pengembangan%20Aplikasi%20Web/tests/setup-integrasi.ts) melempar galat bila `DATABASE_URL` tidak memuat `_uji` serta meniru `"server-only"`, dan (3) [tests/fixture.ts](../../Pengembangan%20Aplikasi%20Web/tests/fixture.ts) memeriksa ulang `_uji` baik saat inisialisasi maupun di awal `bersihkanDb()`.
* **Fixture & Seed Sintetis ([tests/fixture.ts](../../Pengembangan%20Aplikasi%20Web/tests/fixture.ts) & [prisma/seed-uji.ts](../../Pengembangan%20Aplikasi%20Web/prisma/seed-uji.ts)):** Akun uji dibuat memakai instance `betterAuth` khusus uji via `authUji.api.signUpEmail` memakai email sintetis `@uji.local` dan sandi dari `SANDI_UJI`. `seed-uji.ts` menanam 3 akun (`pengguna1`, `pengguna2`, `admin`) dan 2 item sintetis (`id: 9001` milik `pengguna1` dan `id: 9002` milik `pengguna2`), lalu menyinkronkan `setval(pg_get_serial_sequence('"Item"', 'id'), ...)` agar penambahan item E2E tidak bertabrakan dengan ID tetap `9001`/`9002`. Keluaran `npm run db:uji`: `Seed uji selesai: 3 akun dan 2 item sintetis.`

### C. Konfigurasi Playwright ([playwright.config.ts](../../Pengembangan%20Aplikasi%20Web/playwright.config.ts))
* Memuat `.env.test` dengan `override: true` sebelum menjalankan `webServer` (`npm run build && npx next start -p 3100`) agar build produksi Next.js dan server uji memakai `produk_uji`.
* **`setup` project (`e2e/auth.setup.ts`):** Melakukan login satu kali untuk `pengguna1`, `pengguna2`, dan `admin` di halaman `/masuk` lalu menyimpan cookie sesi ke `playwright/.auth/<akun>.json` (diabaikan `.gitignore` agar kredensial sesi uji tidak ter-commit).
* **`chromium` project:** Bergantung pada `setup` (`dependencies: ["setup"]`), memakai `workers: 1`, `retries: process.env.CI ? 2 : 0`, `forbidOnly: !!process.env.CI`, serta reporter `list` dan `html`.

---

## 3. Hasil Vitest

### A. Keluaran `npm run test:unit` dan `npm run test:integrasi` (Lulus 100%)
Kedua project dijalankan terpisah dan bersama-sama dengan hasil **100% lulus**:

```text
> npm run test:unit
 ✓ |unit| src/lib/otorisasi.test.ts (16 tests) 2ms
 ✓ |unit| src/lib/skema.test.ts (13 tests) 4ms
 ✓ |unit| src/app/dasbor/actions.test.ts (7 tests) 10ms

 Test Files  3 passed (3)
      Tests  36 passed (36)
   Duration  121ms

> npm run test:integrasi
 ✓ |integrasi| tests/integrasi/dal-item.test.ts (6 tests)
 ✓ |integrasi| tests/api/keamanan.test.ts (7 tests)
 ✓ |integrasi| tests/api/akses-item.test.ts (14 tests)
 ✓ |integrasi| tests/api/item.test.ts (7 tests)
 ✓ |integrasi| tests/api/item-id.test.ts (9 tests)
 ✓ |integrasi| tests/aksi/hapus-item.test.ts (6 tests)
 ✓ |integrasi| tests/eksternal/cuaca.test.ts (4 tests)
 ✓ |integrasi| tests/api/cuaca.test.ts (2 tests)

 Test Files  8 passed (8)
      Tests  55 passed (55)
   Duration  2.43s
```

Total gabungan di kedua project: **11 berkas uji (`91/91` skenario pengujian) lulus 100%**.

### B. Bukti Uji Berubah Merah Saat Kontrol Dirusak Dengan Sengaja
Untuk membuktikan bahwa asersi uji benar-benar menjaga kontrol keamanan (bukan asersi semu), dua kontrol utama dirusak sementara satu per satu lalu dikembalikan:

1. **Kontrol Server Action `buatItem` (`src/app/dasbor/actions.ts`):** Mengubah sementara argumen pemilik `buatItemMilik` dari sesi `p` menjadi `{ ...p, id: String(fd.get("pemilikId") || p.id) }` lalu menjalankan `npm run test:unit`:

```text
 FAIL |unit| src/app/dasbor/actions.test.ts > buatItem (unit mock) > pemilik diambil dari sesi server, mengabaikan injeksi pemilikId dari formulir
AssertionError: expected "vi.fn()" to be called with arguments: [ ObjectContaining{…}, …(1) ]

Received:
  1st vi.fn() call:
@@ -1,8 +1,8 @@
  [
    {
-     "id": "u-1",
+     "id": "u-2",
      "peran": "PENGGUNA",
    },
```

   Uji `actions.test.ts` langsung gagal (35 lulus, **1 gagal**) karena fungsi menerima ID palsu `"u-2"` alih-alih `"u-1"`. Setelah kode dikembalikan, `npm run test:unit` kembali `36 passed (36)`.

2. **Kontrol DAL `ambilItemMilik` (`src/lib/layanan/item.ts`):** Menghapus sementara `...cakupanItem(p)` pada klausa `where` menjadi `where: { id }` lalu menjalankan `npx vitest run --project integrasi tests/integrasi/dal-item.test.ts`:

```text
 FAIL |integrasi| tests/integrasi/dal-item.test.ts > DAL item dengan basis data uji > ambilItemMilik pada item milik pengguna lain menghasilkan null (anti-IDOR)
AssertionError: expected { id: 62, …(9) } to be null

- Expected:
null

+ Received:
{
  "id": 62,
  "judul": "Lembah Keramat Rahasia B",
  "pemilikId": "BCM7BcZW1Oq2UdBP25qUw2lVjTLIzcXe",
  ...
}
```

   Uji integrasi langsung gagal (5 lulus, **1 gagal**) karena objek milik pengguna lain bocor keluar. Setelah `...cakupanItem(p)` dikembalikan, `tests/integrasi/dal-item.test.ts` kembali lulus `6 passed (6)`.

---

## 4. Hasil Playwright

### A. Keluaran `CI=1 npm run uji:semua` (`npm run e2e`) & Laporan HTML
Menjalankan suite lengkap dengan mode CI (`CI=1 npm run uji:semua`, total waktu `20s`) menghasilkan **11/11 uji Playwright lulus (`0 failed`, `0 flaky`, `0 skipped` dalam `7.3s`)**:
* `3/3` setup akun sintetis (`masuk sebagai pengguna1`, `pengguna2`, `admin`)
* `7/7` uji akses negatif, kontrol positif, & header keamanan di `e2e/akses.spec.ts`
* `1/1` uji alur inti tambah wilayah ulayat di `/dasbor` hingga tampil di `/katalog` pada `e2e/item.spec.ts`

```text
Running 11 tests using 1 worker

  ✓   1 [setup] › e2e/auth.setup.ts:6:3 › masuk sebagai pengguna1 (477ms)
  ✓   2 [setup] › e2e/auth.setup.ts:6:3 › masuk sebagai pengguna2 (219ms)
  ✓   3 [setup] › e2e/auth.setup.ts:6:3 › masuk sebagai admin (214ms)
  ✓   4 [chromium] › e2e/akses.spec.ts:6:3 › tanpa login › halaman dasbor dialihkan ke /masuk (90ms)
  ✓   5 [chromium] › e2e/akses.spec.ts:11:3 › tanpa login › POST /api/v1/item ditolak 401 tanpa menulis data (96ms)
  ✓   6 [chromium] › e2e/akses.spec.ts:34:3 › sebagai pengguna1 › peran salah: daftar pengguna ditolak 403 tanpa membocorkan email (40ms)
  ✓   7 [chromium] › e2e/akses.spec.ts:42:3 › sebagai pengguna1 › IDOR PATCH /api/v1/item/9002 milik pengguna2 menghasilkan 404 tanpa bocor data (39ms)
  ✓   8 [chromium] › e2e/akses.spec.ts:52:3 › sebagai pengguna1 › IDOR DELETE /api/v1/item/9002 milik pengguna2 menghasilkan 404 (35ms)
  ✓   9 [chromium] › e2e/akses.spec.ts:64:3 › sebagai admin (kontrol positif) › daftar pengguna dapat dibaca dengan status 200 (37ms)
  ✓  10 [chromium] › e2e/akses.spec.ts:74:3 › header keamanan HTTP (Pengayaan Modul 11+12) › GET / menyertakan CSP & nosniff serta menyembunyikan X-Powered-By (33ms)
  ✓  11 [chromium] › e2e/item.spec.ts:5:3 › pengguna menambah wilayah ulayat di dasbor dan melihatnya di katalog (351ms)
  11 passed (7.3s)
```

![Laporan HTML Playwright Menunjukkan 11 Uji Lulus Penuh (Setup, E2E Alur Inti, Skenario Negatif, Kontrol Positif, dan Header Keamanan)](./screenshoot/modul-12/01_playwright_html_report.png)

### B. Tabel Skenario Akses Tidak Sah (Negatif), Kontrol Positif, & Header Keamanan
| No | Skenario | Permintaan yang Diuji | Akun / `storageState` | Status Diharapkan | Status & Bukti Aktual |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Tanpa login (halaman)** | `GET /dasbor` | Kosong (`{ cookies: [], origins: [] }`) | Redirect ke `/masuk` | **Lulus (`90ms`)** — URL akhir cocok `/masuk` |
| **2** | **Tanpa login (API)** | `POST /api/v1/item` | Kosong (`{ cookies: [], origins: [] }`) | `401 Unauthorized` & DB tidak berubah | **Lulus (`96ms`)** — Status persis `401`, pencarian ulang `?q=Tanpa+Sesi+Ulayat` mengembalikan `data: []`, log `akses_ditolak` (`alasan: "tanpa_sesi"`) |
| **3** | **Peran salah** | `GET /api/v1/pengguna` | `pengguna1@uji.local` (`PENGGUNA`) | `403 Forbidden`, tanpa `@uji.local` | **Lulus (`40ms`)** — Status persis `403`, respons tidak memuat `@uji.local`, log `izin_ditolak` |
| **4** | **IDOR ubah objek orang lain** | `PATCH /api/v1/item/9002` | `pengguna1@uji.local` -> objek `pengguna2` | `404 Not Found`, tanpa judul item | **Lulus (`39ms`)** — Status persis `404`, `"Zona Sagu Uji Pemohon 2"` tidak bocor |
| **5** | **IDOR hapus objek orang lain** | `DELETE /api/v1/item/9002` | `pengguna1@uji.local` -> objek `pengguna2` | `404 Not Found`, tanpa judul item | **Lulus (`35ms`)** — Status persis `404`, data `9002` tetap utuh |
| **6** | **Kontrol positif peran sah** | `GET /api/v1/pengguna` | `admin@uji.local` (`ADMIN`) | `200 OK`, memuat `admin@uji.local` | **Lulus (`37ms`)** — Membuktikan status `403` di atas bukan akibat endpoint rusak |
| **7** | **Header keamanan (Pengayaan)** | `GET /` | Kosong | `200`, CSP + `nosniff` + `DENY`, tanpa `X-Powered-By` | **Lulus (`33ms`)** — Seluruh header aktif, `x-powered-by` `undefined` |

---

## 5. Cakupan Kode dan Audit Dependensi

### A. Ringkasan Laporan Cakupan (`npm run test:cakupan`, @vitest/coverage-v8)
Ambang batas pada `vitest.config.mts` (`lines: 70`, `branches: 60`) **terpenuhi seluruhnya** tanpa menurunkan ambang:

```text
 % Coverage report from v8
---------------|---------|----------|---------|---------|-------------------
File           | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
---------------|---------|----------|---------|---------|-------------------
All files      |   84.48 |       75 |   91.66 |      84 |
 app/dasbor    |   87.87 |    68.75 |     100 |   88.88 |
  actions.ts   |   87.87 |    68.75 |     100 |   88.88 | 58-64
 lib           |     100 |      100 |     100 |     100 |
  otorisasi.ts |     100 |      100 |     100 |     100 |
  skema.ts     |     100 |      100 |     100 |     100 |
 lib/layanan   |   64.28 |      100 |   83.33 |   61.53 |
  item.ts      |   64.28 |      100 |   83.33 |   61.53 | 9-23
---------------|---------|----------|---------|---------|-------------------
```

**Analisis baris yang belum tercakup:**
1. **`src/app/dasbor/actions.ts` baris `58-64`:** Cabang `catch` khusus kode kesalahan `PrismaClientKnownRequestError` `P2002` (judul duplikat). Cabang gagal validasi utama dan kontrol sesi/kepemilikan sudah tercakup 100%.
2. **`src/lib/layanan/item.ts` baris `9-23`:** Fungsi `daftarItemPublik()` yang memakai direktif Next.js `"use cache"` (`cacheLife`, `cacheTag`), yang memang dirancang dieksekusi oleh runtime server Next.js pada pengujian E2E halaman `/katalog` (`e2e/item.spec.ts`), bukan pada environment Node Vitest terpisah.
3. **`src/lib/otorisasi.ts` & `src/lib/skema.ts`:** Mencapai cakupan **100%** pada seluruh metrik (*statements, branches, functions, lines*).

### B. Keluaran `npm audit` ([docs/bukti/audit-modul-12.txt](../../docs/bukti/audit-modul-12.txt)) & Tindak Lanjut
Menjalankan `npm audit --omit=dev --audit-level=high > ../docs/bukti/audit-modul-12.txt` keluar dengan kode `1` dan mencatat **5 kerentanan** pada dependensi transitif:

| Paket & Rentang Rentan | Tingkat | Asal Ketergantungan | Status & Tindak Lanjut |
| :--- | :--- | :--- | :--- |
| `cross-spawn` (`7.0.0 - 7.1.0`) | **critical** (`GHSA-ghv9-86vm-4v8m`, Windows batch command injection) | Dependensi transitif CLI | **Tidak berdampak di produksi:** hanya dieksekusi ketika memanggil file `.bat`/`.cmd` di Windows, sedangkan produksi TanahKita memakai kontainer Linux non-root tanpa pemanggilan `child_process` terhadap masukan pengguna. |
| `effect` (`<=3.22.0`) | **high** (`GHSA-7589-6fvf-x4pw`, ReDoS `Schema.TemplateLiteral`) | `@prisma/config` -> `prisma` (`7.10.1`) | **Risiko diterima sementara & didokumentasikan:** `npm audit fix --force` memaksa downgrade `prisma` ke `6.12.0` (memutus skema Prisma ORM 7). Selain itu, aplikasi web runtime tidak pernah memanggil `Schema.TemplateLiteral` dari `effect` (hanya dipakai CLI migrasi lokal). Dipantau melalui Dependabot hingga rilis minor/patch Prisma 7 terbaru memperbarui `effect`. |
| `semver` (`7.0.0 - 7.8.5`) | **moderate** (`GHSA-rfgr-cjwv-66j6`, ReDoS range parsing) | Dependensi transitif tooling | Di bawah ambang `high`; tidak menerima input versi *semver* dari pengguna akhir di runtime. |

### C. Konfigurasi `.github/dependabot.yml`
Repositori sudah memiliki [`.github/dependabot.yml`](../../.github/dependabot.yml) terintegrasi lintas ekosistem (`npm` di `/Pengembangan Aplikasi Web`, `pip` di `/Kriptografi`, `docker` di `/`, dan `github-actions` di `/`) dengan jadwal mingguan dan masa tunggu rilis (*cooldown*) 7 hari untuk mencegah serangan rantai pasok paket kompromi. Kutipan bagian `npm`:

```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/Pengembangan Aplikasi Web"
    schedule:
      interval: "weekly"
      day: "monday"
      time: "03:00"
      timezone: "Asia/Jayapura"
    open-pull-requests-limit: 0
    cooldown:
      default-days: 7
      semver-major-days: 14
      semver-minor-days: 7
      semver-patch-days: 3
```

**Catatan keputusan konfigurasi (`open-pull-requests-limit: 0`):** Sesuai preferensi pengelola repositori agar bot tidak membuka PR pembaruan otomatis secara massal selama pengembangan aktif, `open-pull-requests-limit` disetel `0` sementara pemeriksaan kerentanan dilakukan langsung secara deterministik lewat `npm audit --omit=dev` dan Dependabot Alerts, lalu siap diaktifkan (mis. `5`) saat fase pemeliharaan CI di Modul 13 bila diperlukan.

---

## 6. Kendala dan Penyelesaian

1. **Error `server-only` pada `tsx prisma/seed-uji.ts`:**
   * *Penyebab:* Berkas [src/lib/prisma.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/prisma.ts) dan [src/lib/auth.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/auth.ts) mengimpor `"server-only"` serta `nextCookies()`, yang melempar error ketika dijalankan langsung melalui `tsx` di luar bundler Next.js.
   * *Penyelesaian:* Di dalam [tests/fixture.ts](../../Pengembangan%20Aplikasi%20Web/tests/fixture.ts) dibuat instance `PrismaClient` (dengan `PrismaPg`) dan `betterAuth` terpisah khusus lingkungan uji/seed sambil tetap menegakkan guard `DATABASE_URL.includes("_uji")`.
2. **Proteksi Prisma `migrate reset --force` saat dijalankan AI agent & keamanan DB utama:**
   * *Penyebab:* Prisma 7 memblokir eksekusi otomatis `prisma migrate reset --force` oleh agen AI sebagai pengaman penghapusan data permanen.
   * *Penyelesaian:* Basis data uji baru bernama **`produk_uji`** dipisahkan total dari `produk`, lalu skrip `db:uji` memakai **`prisma migrate deploy`** (non-destruktif terhadap skema) yang dilanjutkan pembersihan baris sintetis idempoten via `bersihkanDb()` di `prisma/seed-uji.ts`.
3. **Potensi bentrok *autoincrement ID* setelah seed ID tetap `9001` & `9002`:**
   * *Penyebab:* Menyisipkan item ID eksplisit `9001` dan `9002` pada PostgreSQL tidak otomatis memajukan `Item_id_seq`.
   * *Penyelesaian:* Menjalankan `SELECT setval(pg_get_serial_sequence('"Item"', 'id'), COALESCE((SELECT MAX(id) FROM "Item"), 1))` di akhir `prisma/seed-uji.ts` sehingga insert E2E baru pada `/dasbor` selalu mendapat ID `>= 9003`.

---

## 7. Catatan Pemanfaatan AI

Pemanfaatan asisten AI dicatat secara lengkap pada [AI_LOG.md](../../AI_LOG.md):
* **Alat:** Antigravity AI Coding Assistant (Google DeepMind).
* **Bagian yang Dibantu AI:** Mengonfigurasi `vitest.config.mts` dua project + `@vitest/coverage-v8`, menulis uji unit tabel `skema.test.ts` & `otorisasi.test.ts`, mocking Server Action `actions.test.ts`, fixture Better Auth `tests/fixture.ts`, uji integrasi `tests/integrasi/dal-item.test.ts`, seed & konfigurasi E2E Playwright (`playwright.config.ts`, `auth.setup.ts`, `item.spec.ts`, `akses.spec.ts`), serta menyusun draf `TUGAS_PENDAHULUAN_MODUL_12.md` dan `docs/praktikum/modul-12.md`.
* **Cara Verifikasi Mandiri oleh Mahasiswa:**
  1. Memeriksa bahwa seluruh 3 unit file (`36/36`), 8 integration file (`55/55`), dan Playwright E2E (`11/11`) lulus 100% dalam satu eksekusi CI `CI=1 npm run uji:semua` (`exit 0`).
  2. **Membuktikan uji berubah merah saat kontrol dirusak sengaja** pada kedua lapisan kritis (`buatItem` Server Action memalsukan `pemilikId` -> `actions.test.ts` gagal; `ambilItemMilik` tanpa `cakupanItem(p)` -> `dal-item.test.ts` gagal menerima item orang lain), lalu memulihkan kode hingga hijau kembali.
  3. Mengaudit keluaran asli `coverage`, `npm audit --omit=dev`, dan `.gitignore` agar `.env.test` maupun `playwright/.auth/` tidak pernah ikut terlacak Git.
