# Dokumen Teknis Modul 11 — Praktikum Keamanan Aplikasi Web (OWASP Top 10:2025)

* **Nama / NIM:** Yosafat Jacobus / `105224016`
* **Repositori:** [https://github.com/yosafatjac/tanahkita](https://github.com/yosafatjac/tanahkita)
* **Produk:** **TanahKita** — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua (Kabupaten Mimika)
* **Tumpukan Teknologi:** Next.js `16.4.6` (App Router, Cache Components), Better Auth `1.7.30`, Prisma ORM `7.10.1`, PostgreSQL `18`, Zod `4.6.7`, Vitest `5.1.2`

---

## 1. Tujuan & Cakupan Audit Modul 11

Praktikum Modul 11 mengevaluasi dan memperkeras aplikasi web **TanahKita** terhadap kategori risiko utama **OWASP Top 10:2025**, khususnya:
1. **`A01:2025` (*Broken Access Control*):** Pencegahan IDOR antar-pengguna & penolakan injeksi properti asing (*mass assignment*).
2. **`A02:2025` (*Security Misconfiguration*):** Penonaktifan `X-Powered-By`, konfigurasi header keamanan HTTP (*CSP*, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), serta isolasi berkas sesi sementara `.lab/` & `.env*`.
3. **`A03:2025` (*Software Supply Chain Failures*):** Audit dependensi produksi (`npm audit --omit=dev`) dan pencatatan risiko tersisa.
4. **`A05:2025` (*Injection*):** Pencegahan SQL Injection pada pencarian `GET /api/v1/item?q=` dengan Prisma *parameterized query* + validasi Zod serta pencegahan Stored XSS melalui escaping JSX bawaan React tanpa sink berbahaya.
5. **`A09:2025` (*Security Logging and Alerting Failures*):** Pencatatan kejadian keamanan terstruktur format JSON satu baris dengan redaksi otomatis nilai rahasia.

---

## 2. Ringkasan Perubahan Teknis & Kontrol Keamanan (`A01`, `A02`, `A05`, `A09`)

| Kategori OWASP | Berkas yang Diubah / Ditambahkan | Kontrol Teknis yang Diterapkan |
| :--- | :--- | :--- |
| **`A01` (*Access Control*)** | [src/lib/skema.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/skema.ts), [src/app/api/v1/item/[id]/route.ts](../../Pengembangan%20Aplikasi%20Web/src/app/api/v1/item/%5Bid%5D/route.ts), [src/lib/layanan/item.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/layanan/item.ts) | `skemaItemBaru` & `skemaItemUbah` memakai `.strict()` (menolak properti asing seperti `pemilikId` dengan `422`); mutasi `ubahItemMilik` & `hapusItemMilik` mengunci `where: { id, ...cakupanItem(p) }` dan membalas `404` bila `count === 0`. |
| **`A02` (*Misconfiguration*)** | [next.config.ts](../../Pengembangan%20Aplikasi%20Web/next.config.ts), [.gitignore](../../.gitignore) | Menyetel `poweredByHeader: false` dan header keamanan HTTP (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`) untuk `"/(.*)"`; menambahkan `.lab/` ke `.gitignore`. |
| **`A05` (*SQLi & XSS*)** | [src/lib/skema.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/skema.ts), [src/app/api/v1/item/route.ts](../../Pengembangan%20Aplikasi%20Web/src/app/api/v1/item/route.ts), [docs/api/openapi.yaml](../api/openapi.yaml) | Parameter `q` pada `GET /api/v1/item?q=` dibatasi Zod `trim().max(50)` dan diteruskan ke `prisma.item.findMany` (`contains: q, mode: "insensitive"`) tanpa `$queryRawUnsafe`; render UI memakai JSX murni tanpa `dangerouslySetInnerHTML`. |
| **`A09` (*Security Logging*)** | [src/lib/log-keamanan.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/log-keamanan.ts), [src/app/(auth)/actions.ts](../../Pengembangan%20Aplikasi%20Web/src/app/%28auth%29/actions.ts), [src/app/api/v1/pengguna/route.ts](../../Pengembangan%20Aplikasi%20Web/src/app/api/v1/pengguna/route.ts) | Fungsi `catatKejadian()` mencatat event `akses_ditolak`, `login_gagal`, `daftar_gagal`, dan `pencarian_mencurigakan` dalam format JSON satu baris dengan redaksi kunci `/pass\|token\|cookie\|secret\|auth\|key/i` menjadi `"[REDACTED]"`. |

---

## 3. Bukti Pengujian & Audit Keamanan (`2026-12-18`)

### A. Pengujian Otomatis Vitest (`tests/api/keamanan.test.ts` + Suite Penuh)
Menjalankan `npm run test:run` di direktori `Pengembangan Aplikasi Web/` menghasilkan **`7 passed (7)` berkas uji** dan **`49 passed (49)` skenario pengujian** (`1.28s`), mencakup:
1. **`tests/api/keamanan.test.ts` (7 skenario baru):**
   * `GET /api/v1/item?q=%25'%20OR%201%3D1--%20` $\rightarrow$ status `200`, `data: []`, `meta.total: 0`, dan memicu log JSON `pencarian_mencurigakan`.
   * `GET /api/v1/item?q=<51 karakter>` $\rightarrow$ status `400` (`application/problem+json`).
   * `GET /api/v1/item?q=Hutan` $\rightarrow$ status `200`, mengembalikan 1 item yang cocok.
   * `POST /api/v1/item` dengan `<img src=x onerror=alert(1)>` $\rightarrow$ tersimpan utuh sebagai teks literal tanpa sink berbahaya di `src/`.
   * `POST /api/v1/item` dengan properti asing `pemilikId: "admin-palsu"` $\rightarrow$ ditolak `422` (`application/problem+json`).
   * `nextConfig.poweredByHeader === false` dan seluruh 5 header keamanan HTTP aktif pada `await nextConfig.headers()`.
   * `catatKejadian()` mencetak JSON satu baris terstruktur serta menyensor `password` dan `token` menjadi `"[REDACTED]"`.
2. **Suite Uji Regresi Sebelumnya (42 skenario tetap lulus 100%):**
   * `tests/api/akses-item.test.ts` (14), `tests/aksi/hapus-item.test.ts` (6), `tests/api/item.test.ts` (7), `tests/api/item-id.test.ts` (9), `tests/eksternal/cuaca.test.ts` (4), dan `tests/api/cuaca.test.ts` (2).

### B. Pemeriksaan Kebersihan Kode Statis, Build, Tipe, & OpenAPI
* **`git grep -n "dangerouslySetInnerHTML\|\$queryRawUnsafe" "Pengembangan Aplikasi Web/src"`:** `0` kecocokan (*clean*).
* **`npm run lint` (`eslint .`):** `0` galat / `0` peringatan.
* **`npm run build` (`next build` Next.js 16.4.6 Turbopack):** Kompilasi TypeScript dan generasi `17/17` rute berhasil bersih.
* **`npx tsc --noEmit`:** `0` galat tipe.
* **`npx --yes @redocly/cli lint docs/api/openapi.yaml`:** Valid tanpa galat (`13ms`), termasuk parameter kueri baru `q`.

### C. Hasil Audit Dependensi (`A03:2025`)
Menjalankan `npm --prefix "Pengembangan Aplikasi Web" audit --omit=dev`:
* Ditemukan **5 kerentanan** pada paket transitif (`1 moderate` pada `semver`, `3 high` pada `effect` lewat `@prisma/config` $\rightarrow$ `prisma`, dan `1 critical` pada `cross-spawn` yang hanya berdampak saat eksekusi batch file di Windows).
* Didokumentasikan sebagai risiko tersisa di [docs/keamanan.md](../keamanan.md#a032025--software-supply-chain-failures) karena perbaikan paksa (`--force`) akan men-downgrade `prisma` ke `6.12.0` dan memutus kesesuaian Prisma ORM 7, sementara lingkungan produksi TanahKita memakai kontainer Linux non-root tanpa eksekusi batch Windows.

### D. Tangkapan Layar Browser & Verifikasi Header HTTP Langsung
Selain uji otomatis Vitest, aplikasi produksi lokal (`next start -p 3000`) diverifikasi langsung melalui browser dan `curl -sI`:

1. **Verifikasi Header Keamanan HTTP Langsung (`curl -sI http://localhost:3000/katalog`):**
   Header `X-Powered-By` sudah tidak dikirimkan dan kelima header perlindungan aktif pada respons `HTTP/1.1 200 OK`:

```text
HTTP/1.1 200 OK
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://api.open-meteo.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()
```

2. **Tampilan Katalog Aktif Dengan Perlindungan Header Keamanan:**

![Halaman Katalog TanahKita Aktif dengan Header Keamanan HTTP](./screenshoot/modul-11/01_katalog_tanahkita.png)

3. **Pengujian SQL Injection pada Pencarian API (`GET /api/v1/item?q=%25'%20OR%201%3D1--%20`):**
   Payload tidak membocorkan baris basis data maupun menyebabkan *syntax error*; API membalas kosong secara aman:

![Pengujian SQL Injection pada GET /api/v1/item?q= Mengembalikan Data Kosong Secara Aman](./screenshoot/modul-11/02_uji_sqli_api_aman.png)

4. **Proteksi *Broken Access Control* (`A01`) pada Rute Terproteksi (`/dasbor`):**
   Mengakses `/dasbor` tanpa cookie sesi otomatis mengalihkan pengguna ke halaman `/masuk?dari=%2Fdasbor`:

![Proteksi Broken Access Control (A01) Mengalihkan Akses /dasbor Tanpa Sesi ke /masuk](./screenshoot/modul-11/03_proteksi_dasbor_redirect_masuk.png)

---

## 4. Penjelasan Keputusan Teknis

1. **Mengapa `404 Not Found` Dipilih untuk Penolakan IDOR daripada `403 Forbidden`?**
   Membalas `403` untuk item milik pengguna lain dan `404` untuk item yang tidak ada membocorkan informasi kepada penyerang mengenai ID item mana saja yang eksis di basis data (*ID enumeration*). Dengan menyatukan filter `where: { id, ...cakupanItem(p) }`, baik item fiktif maupun item milik pengguna lain sama-sama mengembalikan `404` dengan badan `application/problem+json`.
2. **Mengapa Kueri Prisma *Parameterized* Lebih Aman daripada `$queryRawUnsafe`?**
   Prisma Client meneruskan nilai `q` sebagai parameter terikat (`$1`, `$2`, `$3` pada `ILIKE ('%' || $1 || '%')`), bukan menyambung string SQL secara langsung. Payload `' OR 1=1-- ` diperlakukan sebagai teks pencarian harfiah sehingga tidak dapat mengubah struktur logika `WHERE` PostgreSQL.
3. **Alasan Konfigurasi CSP Saat Ini & Rencana Lanjutan:**
   `Content-Security-Policy` menyertakan `'unsafe-inline'` pada `script-src` dan `style-src` agar hidrasi Next.js App Router tetap berjalan mulus tanpa harus mengubah seluruh halaman menjadi dinamis untuk menyuntikkan *nonce* per-request. Sebagai pelapis tambahan, seluruh sumber lain dikunci ketat (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `connect-src 'self' https://api.open-meteo.com`).
4. **Pemisahan Redaksi Log Keamanan (`A09`):**
   Penyerang atau pengembang tidak boleh membiarkan token sesi atau kata sandi masuk ke log JSON. Fungsi `bersihkanDetail()` di `src/lib/log-keamanan.ts` memastikan setiap kunci sensitif otomatis diganti `"[REDACTED]"` sebelum ditulis ke aliran stderr maupun berkas `TANAHKITA_SECURITY_LOG_FILE`.

---

## 5. Pencatatan Pemanfaatan AI

Pemanfaatan asisten AI dicatat secara lengkap pada [AI_LOG.md](../../AI_LOG.md):
* **Kontribusi AI:** Membantu merancang utilitas `src/lib/log-keamanan.ts`, memperketat skema `.strict()` & parameter `?q=`, menambahkan header HTTP pada `next.config.ts`, menulis 7 uji keamanan Vitest pada `tests/api/keamanan.test.ts`, serta menyusun pemetaan 6 kategori OWASP Top 10:2025 pada `docs/keamanan.md`.
* **Verifikasi Mandiri Mahasiswa:** Memastikan kompatibilitas penuh dengan seluruh 42 pengujian Modul 9–10 (`49/49` Vitest lulus), memverifikasi `next build`, `eslint`, `tsc`, `@redocly/cli lint`, hasil `git grep`, serta mencatat keluaran asli `npm audit --omit=dev` tanpa rekayasa.
