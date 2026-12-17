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
| **3. Pintu Masuk Server** | `src/app/dasbor/actions.ts`, `src/app/api/v1/**` | Setiap Server Action dan Route Handler wajib memeriksa `ambilSesi()` (`401`), `boleh()` (`403`), dan validasi Zod (`400`/`422`) di baris awal. |
| **4. Data Access Layer & Kueri** | `src/lib/dal.ts`, `src/lib/layanan/item.ts` | Memverifikasi sesi ke tabel `session` PostgreSQL (`auth.api.getSession`) dan mengunci klausa `where` Prisma dengan `cakupanItem(p)` (`404`). |
