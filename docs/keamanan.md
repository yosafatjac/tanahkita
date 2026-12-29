# Dokumen Keamanan Produk — TanahKita

* **Produk:** **TanahKita** — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua (Kabupaten Mimika)
* **Pengembang:** Yosafat Jacobus (`105224016`)
* **Repositori:** [https://github.com/yosafatjac/tanahkita](https://github.com/yosafatjac/tanahkita)
* **Pustaka Autentikasi:** `better-auth@1.7.30` (Prisma ORM 7 + PostgreSQL 18, hash bawaan `scrypt`, sesi basis data tabel `session` dengan cookie `better-auth.session_token` `HttpOnly`)

---

## 1. Matriks Akses Produk (`resource:aksi`) — Modul 10

Matriks akses diimplementasikan sebagai sumber kebenaran tunggal pada [src/lib/otorisasi.ts](../Pengembangan%20Aplikasi%20Web/src/lib/otorisasi.ts) dengan prinsip ***deny by default*** dan ***least privilege***. Akun pendaftaran mandiri selalu mendapatkan peran bawaan `PENGGUNA` (`input: false` pada `additionalFields.role`), sedangkan promosi peran dilakukan melalui skrip server [prisma/jadikan-admin.ts](../Pengembangan%20Aplikasi%20Web/prisma/jadikan-admin.ts).

| Izin (`resource:aksi`) | Pintu Masuk (Halaman / Server Action / Route Handler) | Tamu | `PENGGUNA` (Pemohon Adat) | `VERIFIKATOR` (Verifikator Adat) | `ADMIN` (Tetua Adat) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `item:baca-publik` | `/katalog`, `GET /api/v1/item`, `GET /api/v1/item/{id}`, `GET /api/v1/cuaca` | Ya | Ya | Ya | Ya |
| `item:baca-milik` | `/dasbor` (`daftarItemMilik` dengan `cakupanItem(p)`) | `401` *(redirect `/masuk`)* | Ya *(milik sendiri)* | Ya *(milik sendiri)* | Ya *(semua item)* |
| `item:buat` | `POST /api/v1/item` & Server Action `buatItem` / `simpanUlayatAction` | `401` | Ya | Ya | Ya |
| `item:ubah-milik` | `PATCH /api/v1/item/{id}` & Server Action `ubahItem` (milik sendiri) | `401` | Ya | Ya | Ya |
| `item:hapus-milik` | `DELETE /api/v1/item/{id}` & Server Action `hapusItem` (milik sendiri) | `401` | Ya | Ya | Ya |
| `item:kelola-semua` | `PATCH` / `DELETE /api/v1/item/{id}` & `hapusItem` (**milik pengguna lain**) | `401` | `404` | `404` | Ya |
| `ulasan:baca` | `GET /api/v1/item/{id}/ulasan` | Ya | Ya | Ya | Ya |
| `ulasan:buat` | Server Action `tambahUlasan` | `401` | Ya | Ya | Ya |
| `ulasan:kelola-milik` | Server Action `ubahUlasan` & `hapusUlasan` (milik sendiri) | `401` | Ya | Ya | Ya |
| `ulasan:kelola-semua` | Server Action `ubahUlasan` & `hapusUlasan` (**milik pengguna lain**) | `401` | `404` | Ya | Ya |
| `pengguna:lihat` | `GET /api/v1/pengguna` (DTO minimal tanpa `password`/token) | `401` | `403` | `403` | Ya |
| `pengguna:ubah-peran` | Pengubahan peran pengguna (`/admin/pengguna` / skrip server) | `401` | `403` | `403` | Ya |

---

## 2. Aturan Kepemilikan Objek & Semantik Kode Status Penolakan

1. **Pengikatan Pemilik (`pemilikId`):**
   Tabel `Item` menyimpan pemilik pada kolom `pemilikId` (`String?`, berindeks `@@index([pemilikId])`, berelasi ke `User.id`). Nilai `pemilikId` selalu diisi dari `sesi.user.id` melalui Data Access Layer ([src/lib/dal.ts](../Pengembangan%20Aplikasi%20Web/src/lib/dal.ts)), tidak pernah dibaca dari `FormData`, body JSON, `searchParams`, atau `<input type="hidden">`.
2. **Filter Kueri Berkepemilikan (`cakupanItem`):**
   Setiap kueri baca/ubah/hapus berkepemilikan menyertakan `cakupanItem(p)`:
   * Bagi `ADMIN` (pemegang `item:kelola-semua`): filter kosong `{}` (dapat mengelola seluruh item termasuk data benih warisan tanpa `pemilikId`).
   * Bagi `PENGGUNA` dan `VERIFIKATOR`: `{ pemilikId: p.id }`.
3. **Semantik Kode Status:**
   * **`401 Unauthorized`:** Belum masuk, cookie sesi tidak ada, palsu, kedaluwarsa, atau sudah dicabut dari tabel `session`.
   * **`403 Forbidden`:** Sesi pengguna valid, tetapi perannya tidak memiliki izin pada matriks RBAC (contoh: `PENGGUNA` memanggil `GET /api/v1/pengguna`).
   * **`404 Not Found`:** Objek tidak ditemukan **atau** objek milik pengguna lain (terfilter oleh `cakupanItem(p)` sehingga `count === 0`). Dipilih `404` alih-alih `403` agar penyerang tidak dapat memetakan keberadaan ID milik pengguna lain (*anti-ID enumeration / anti-IDOR*).

---

## 3. Lapisan Pertahanan Berlapis (*Defense-in-Depth*)

| Lapisan | Berkas | Fungsi & Batasan |
| :--- | :--- | :--- |
| **1. Pengalihan Optimistik** | `src/proxy.ts` | Memeriksa keberadaan cookie `getSessionCookie(request)` tanpa kueri DB untuk mengalihkan tamu ke `/masuk`; **bukan** pagar otorisasi (mitigasi risiko sekelas `CVE-2025-29927`). |
| **2. Antarmuka & Layout** | `src/app/dasbor/page.tsx`, `Navbar.tsx` | Menyesuaikan tampilan per pengguna di dalam `<Suspense>`. |
| **3. Pintu Masuk Server** | `src/app/dasbor/actions.ts`, `src/app/api/v1/**` | Setiap Server Action dan Route Handler wajib memeriksa `ambilSesi()` (`401`), `boleh()` (`403`), validasi Zod (`400`/`422`), dan pencatatan `catatKejadian()` pada kegagalan autentikasi/akses. |
| **4. Data Access Layer & Kueri** | `src/lib/dal.ts`, `src/lib/layanan/item.ts` | Memverifikasi sesi ke tabel `session` PostgreSQL (`auth.api.getSession`) dan mengunci klausa `where` Prisma dengan `cakupanItem(p)` (`404`). |

---

## 4. Analisis Enam Kategori Risiko OWASP Top 10:2025 pada TanahKita

Bagian ini mendokumentasikan analisis ancaman, mitigasi yang diimplementasikan, bukti verifikasi nyata, keterbatasan saat ini, dan risiko tersisa (*residual risk*) untuk produk **TanahKita** (`v0.3`) sebagai dasar pengerjaan Tugas Akhir:

### A01:2025 — *Broken Access Control*
* **Ancaman Spesifik Produk:** Pengguna terdaftar (`PENGGUNA` / `VERIFIKATOR`) memodifikasi atau menghapus arsip wilayah ulayat milik marga lain dengan mengganti `{id}` pada `PATCH` atau `DELETE /api/v1/item/{id}` (**IDOR/BOLA**), atau mengirim `pemilikId` / `role: "ADMIN"` secara paksa pada payload pendaftaran maupun pembuatan item (**Mass Assignment**).
* **Mitigasi Diterapkan:**
  * Penegakan `ambilSesi()` dari DAL ([src/lib/dal.ts](../Pengembangan%20Aplikasi%20Web/src/lib/dal.ts)) dan matriks izin RBAC ([src/lib/otorisasi.ts](../Pengembangan%20Aplikasi%20Web/src/lib/otorisasi.ts)) di seluruh Route Handler & Server Action.
  * Penguncian kueri mutasi dengan `where: { id, ...cakupanItem(p) }` pada `ubahItemMilik` dan `hapusItemMilik` ([src/lib/layanan/item.ts](../Pengembangan%20Aplikasi%20Web/src/lib/layanan/item.ts)) dengan respons `404` seragam (*anti-ID enumeration*).
  * Penguncian `additionalFields.role.input: false` di Better Auth ([src/lib/auth.ts](../Pengembangan%20Aplikasi%20Web/src/lib/auth.ts)) dan `.strict()` pada `skemaItemBaru` serta `skemaItemUbah` ([src/lib/skema.ts](../Pengembangan%20Aplikasi%20Web/src/lib/skema.ts)).
* **Bukti Verifikasi:** `tests/api/akses-item.test.ts` (14 skenario), `tests/aksi/hapus-item.test.ts` (6 skenario), dan uji penolakan properti asing `pemilikId` (`422`) di `tests/api/keamanan.test.ts` seluruhnya lulus (`vitest run`).
* **Keterbatasan & Risiko Tersisa:** Promosi peran `ADMIN` saat ini hanya lewat skrip CLI server (`prisma/jadikan-admin.ts`), belum tersedia antarmuka manajemen peran dengan log persetujuan dua otoritas adat. Selain itu, halaman detail publik `/katalog/[id]` masih merender tombol hapus/ubah yang bergantung pada validasi penolakan di Server Action.

### A02:2025 — *Security Misconfiguration*
* **Ancaman Spesifik Produk:** Kebocoran identitas kerangka kerja (`X-Powered-By: Next.js`), risiko *clickjacking* melalui `<iframe>`, MIME-type *sniffing*, serta pemuatan skrip pihak ketiga tidak sah di peramban warga.
* **Mitigasi Diterapkan:** Konfigurasi `poweredByHeader: false` dan header keamanan HTTP (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`) untuk rute `"/(.*)"` pada [next.config.ts](../Pengembangan%20Aplikasi%20Web/next.config.ts). Penambahan `.lab/` ke `.gitignore` dan penggunaan `.env.example` tanpa nilai rahasia asli.
* **Bukti Verifikasi:** Pengujian otomatis `tests/api/keamanan.test.ts` memastikan `poweredByHeader === false` serta seluruh header wajib terpasang dan `next build` berjalan bersih.
* **Keterbatasan & Risiko Tersisa:** Direktif CSP masih memuat `'unsafe-inline'` pada `script-src` dan `style-src` agar skrip hidrasi bawaan Next.js dan *inline styles* tetap berjalan tanpa nonce per-request; serta header `Strict-Transport-Security` (HSTS) dan pengakhiran TLS 1.2/1.3 didelegasikan ke *reverse proxy* Caddy pada infrastruktur kontainer (`sec-0.3`).

### A03:2025 — *Software Supply Chain Failures*
* **Ancaman Spesifik Produk:** Kerentanan pada dependensi npm pihak ketiga (misalnya CVE pada utilitas CLI/transitif) atau masuknya paket berbahaya melalui pembaruan otomatis tanpa penundaan.
* **Mitigasi Diterapkan:** Penguncian versi persis melalui `package-lock.json`, penggunaan `.github/dependabot.yml` dengan kebijakan penundaan (*cooldown*) 7 hari, serta audit dependensi menggunakan `npm audit --omit=dev`.
* **Bukti Verifikasi:** Hasil eksekusi `npm --prefix "Pengembangan Aplikasi Web" audit --omit=dev` pada `2026-12-18` (salinan keluaran tersimpan di [docs/bukti/audit-modul-12.txt](./bukti/audit-modul-12.txt), kode keluar `1` pada `--audit-level=high`) mencatat **5 kerentanan** pada paket transitif tooling/dependensi (`1 moderate`: `semver` ReDoS; `3 high`: `effect` melalui `@prisma/config` $\rightarrow$ `prisma`; `1 critical`: `cross-spawn` injeksi argumen/perintah khusus sistem operasi **Windows**).
* **Keterbatasan & Risiko Tersisa:** Kerentanan pada `cross-spawn` (khusus Windows batch file) dan `effect` belum dapat dihilangkan tanpa memutus kompatibilitas `prisma@7.10.1` (`npm audit fix --force` men-downgrade ke `prisma@6.12.0`). Risiko tersisa dimitigasi karena server produksi TanahKita berjalan di atas kontainer Linux non-root (`node:22-alpine`) tanpa eksekusi batch Windows dan tanpa mengekspos CLI Prisma ke input pengguna.

### A05:2025 — *Injection* (SQL Injection & Stored XSS)
* **Ancaman Spesifik Produk:** Penyerang menyisipkan payload SQL Injection pada kueri pencarian `GET /api/v1/item?q=` (`%' OR 1=1-- `) untuk membocorkan seluruh baris termasuk item arsip terbatas, atau menyisipkan skrip `<img src=x onerror=alert(1)>` pada deskripsi wilayah ulayat (**Stored XSS**).
* **Mitigasi Diterapkan:**
  * Parameter `q` divalidasi dengan Zod (`z.string().trim().max(50)`) di [src/lib/skema.ts](../Pengembangan%20Aplikasi%20Web/src/lib/skema.ts) dan dikueri menggunakan *parameterized query builder* Prisma (`contains: q, mode: "insensitive"`) di [src/app/api/v1/item/route.ts](../Pengembangan%20Aplikasi%20Web/src/app/api/v1/item/route.ts) tanpa `$queryRawUnsafe`.
  * Seluruh teks deskripsi dan ulasan di-render langsung lewat JSX React (`{item.deskripsi}`) tanpa `dangerouslySetInnerHTML`.
* **Bukti Verifikasi:** `tests/api/keamanan.test.ts` membuktikan `GET /api/v1/item?q=%25'%20OR%201%3D1--%20` mengembalikan `[]` (`200`), `q` sepanjang 51 karakter ditolak `400`, payload XSS disimpan sebagai string mentah, dan pemindaian statis `git grep -n "dangerouslySetInnerHTML\|\$queryRawUnsafe" "Pengembangan Aplikasi Web/src"` menghasilkan **0 temuan**.
* **Keterbatasan & Risiko Tersisa:** Pencarian `?q=` baru tersedia pada RESTful API `/api/v1/item`, sedangkan penyaringan di antarmuka web `/katalog` masih memakai komponen sisi klien yang menerima dataset publik tervalidasi. Pengawasan berkelanjutan (*CI check*) diperlukan agar pengembang baru tidak menambahkan `$queryRawUnsafe` di masa mendatang.

### A07:2025 — *Authentication Failures*
* **Ancaman Spesifik Produk:** Tebakan kata sandi otomatis (*brute-force* / *credential stuffing*), pembocoran akun terdaftar lewat pesan galat spesifik (*account enumeration*), serta pencurian token sesi via JavaScript atau pengisian cookie palsu.
* **Mitigasi Diterapkan:** Hash lambat `scrypt` per pengguna di PostgreSQL lewat Better Auth 1.7.30, cookie sesi `better-auth.session_token` berbendera `HttpOnly` & `SameSite=Lax`, batas panjang kata sandi `8–128` karakter, pesan galat netral identik (`"Email atau kata sandi salah."`) pada [actions.ts](../Pengembangan%20Aplikasi%20Web/src/app/(auth)/actions.ts), dan verifikasi sesi basis data di [dal.ts](../Pengembangan%20Aplikasi%20Web/src/lib/dal.ts) (tidak mengandalkan `proxy.ts`).
* **Bukti Verifikasi:** Uji `curl` cookie palsu pada Modul 10 (`docs/praktikum/modul-10.md`) membuktikan `GET /dasbor` tetap memblokir akses di tingkat DAL meskipun `proxy.ts` meloloskan keberadaan nama cookie.
* **Keterbatasan & Risiko Tersisa:** *Rate limiting* login saat ini belum memakai penyimpanan terdistribusi (Redis) atau autentikasi multifaktor (MFA/TOTP/Passkey) bagi akun `ADMIN` Tetua Adat; pembatasan laju tingkat jaringan didelegasikan ke *reverse proxy* pada arsitektur `sec-0.3`.

### A09:2025 — *Security Logging and Alerting Failures*
* **Ancaman Spesifik Produk:** Upaya penembusan IDOR (`404`), percobaan akses endpoint terlarang (`401`/`403`), kegagalan login berulang, dan probing SQLi (`%' OR 1=1-- `) tidak tercatat sehingga tidak dapat ditindaklanjuti, atau log justru mencetak kata sandi dan cookie sesi secara mentah.
* **Mitigasi Diterapkan:** Modul pencatatan kejadian keamanan terstruktur [src/lib/log-keamanan.ts](../Pengembangan%20Aplikasi%20Web/src/lib/log-keamanan.ts) (`catatKejadian` & `deteksiPolaMencurigakan`) yang menghasilkan log JSON satu baris (`waktu`, `layanan`, `event`, konteks rute/aktor), secara otomatis menyensor properti `/pass|token|cookie|secret|auth|key/i` menjadi `"[REDACTED]"`, memotong string maksimal 160 karakter, dan mendukung pengaliran ke berkas terpusat lewat `TANAHKITA_SECURITY_LOG_FILE`.
* **Bukti Verifikasi:** `tests/api/keamanan.test.ts` mengonfirmasi emisi JSON terstruktur saat probing SQLi pada `?q=` serta memastikan `password` dan `token` tersensor menjadi `"[REDACTED]"` tanpa kebocoran teks rahasia.
* **Keterbatasan & Risiko Tersisa:** Pencatatan log keamanan di level aplikasi belum otomatis mengirim notifikasi *real-time* (webhook/SIEM); aturan korelasi dan deteksi peringatan disiapkan pada fase infrastruktur KKS (`security/detection/`).

---

## 5. Ringkasan Laporan Pengujian Keamanan Terpadu (`v0.3`)

Seluruh pengujian keamanan dijalankan ulang setelah perubahan terakhir pada `2026-12-18` menggunakan **Vitest `5.1.2`** terhadap basis data uji PostgreSQL 18 (`produk_test`), **`eslint`**, **`next build`**, **`tsc --noEmit`**, dan **`@redocly/cli`**.

| Kategori Uji | Skenario yang Diuji | Hasil Diharapkan | Hasil Terukur | Status |
| :--- | :--- | :---: | :---: | :-: |
| **Tanpa Sesi (`401`)** | `POST /api/v1/item`, `PATCH` & `DELETE /api/v1/item/{id}`, `GET /api/v1/pengguna`, Server Action `buatItem` & `hapusItem` tanpa sesi | `401` (`problem+json`) / ditolak DAL | Seluruh rute API membalas `401`, log `akses_ditolak` tercatat | **LULUS** |
| **Peran Salah (`403`)** | `PENGGUNA` & `VERIFIKATOR` mengakses `GET /api/v1/pengguna` | `403 Forbidden` | Keduanya mendapat `403` (`problem+json`); hanya `ADMIN` `200` | **LULUS** |
| **Objek Pengguna Lain (`404` IDOR)** | `PENGGUNA` B & `VERIFIKATOR` memanggil `PATCH` / `DELETE /api/v1/item/{id}` milik A | `404 Not Found` | Kueri `cakupanItem(p)` mengembalikan `404`, data A utuh | **LULUS** |
| **Injeksi Properti (`422`)** | `POST /api/v1/item` menyertakan `"pemilikId": "admin-palsu"` | `422` (`strict()`) | Ditolak Zod `.strict()` dengan `application/problem+json` | **LULUS** |
| **SQL Injection (`?q=`)** | `GET /api/v1/item?q=%25'%20OR%201%3D1--%20` & `q` sepanjang 51 karakter | `200 []` & `400` | Hasil kosong `[]`, log `pencarian_mencurigakan` tercatat; `q>50` `400` | **LULUS** |
| **Stored XSS & Sink Statis** | Deskripsi `<img src=x onerror=alert(1)>` + `git grep` sink berbahaya di `src/` | Literal aman & 0 temuan | Disimpan sebagai teks literal; `0` temuan `dangerouslySetInnerHTML`/`$queryRawUnsafe` | **LULUS** |
| **Header Keamanan (`A02`)** | Pemeriksaan `nextConfig.poweredByHeader` & `nextConfig.headers()` | `false` & 5 header aktif | `CSP`, `nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy` terpasang | **LULUS** |
| **Log & Redaksi Rahasia (`A09`)** | Memanggil `catatKejadian()` dengan `password` & `token` tiruan | `"[REDACTED]"` | Output JSON satu baris valid; teks rahasia tidak muncul | **LULUS** |
| **Suite Uji Otomatis Penuh** | `npm run test:run` (`7` berkas uji: `akses-item`, `hapus-item`, `item`, `item-id`, `cuaca`, `eksternal/cuaca`, `keamanan`) | Semua skenario lulus | **`7 passed (7)` berkas, `49 passed (49)` pengujian** (`1.28s`) | **LULUS** |
| **Build, Tipe, & Kontrak API** | `npm run lint`, `npm run build`, `npx tsc --noEmit`, `@redocly/cli lint` | `0` galat | Semuanya selesai bersih (`0` galat; OpenAPI valid `13ms`) | **LULUS** |
