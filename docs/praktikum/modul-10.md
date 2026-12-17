# Dokumen Teknis Modul 10 — Autentikasi dan Otorisasi

* **Nama/NIM**     : Yosafat Jacobus / 105224016
* **Repositori**   : [https://github.com/yosafatjac/tanahkita](https://github.com/yosafatjac/tanahkita)
* **Branch kerja** : `praktikum/modul-10`
* **Pustaka**      : `better-auth@1.7.30` (dengan `@prisma/adapter-pg` & Prisma ORM `7.10.1` pada PostgreSQL `18.6`)
* **Produk**       : **TanahKita** — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua (Kabupaten Mimika)

---

## 1. Rancangan Autentikasi

### A. Metode Masuk, Strategi Sesi, Masa Berlaku, dan Atribut Cookie Sesi
* **Metode Masuk:** Autentikasi berbasis **Email dan Kata Sandi** (`emailAndPassword.enabled: true`) yang dikonfigurasi pada [src/lib/auth.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/auth.ts) dan diekspos melalui satu Route Handler *catch-all* [src/app/api/auth/[...all]/route.ts](../../Pengembangan%20Aplikasi%20Web/src/app/api/auth/%5B...all%5D/route.ts) (`toNextJsHandler(auth)`), dilengkapi plugin `nextCookies()` sebagai elemen terakhir `plugins` agar Server Action (`daftar`, `masuk`, `keluar` pada [src/app/(auth)/actions.ts](../../Pengembangan%20Aplikasi%20Web/src/app/%28auth%29/actions.ts)) dapat memasang dan menghapus cookie sesi secara langsung.
* **Strategi Sesi & Masa Berlaku:** Menggunakan **sesi berkeadaan (*stateful database session*)** pada tabel **`session`** di PostgreSQL 18 (dibangkitkan bersama tabel `user`, `account`, dan `verification` melalui migrasi `20261210182017_auth_dan_pemilik`) dengan masa berlaku bawaan **7 hari**. Karena rekaman sesi tersimpan di basis data, sesi dapat dicabut seketika dari sisi server (*server-side revocation*) dengan menghapus baris pada tabel `session` saat pengguna menekan tombol **Keluar** (`auth.api.signOut`) atau saat perannya diubah.
* **Atribut Cookie Sesi:** Peramban hanya menyimpan token sesi acak di dalam cookie bernama **`better-auth.session_token`** dengan atribut keamanan **`HttpOnly`** (mencegah pembacaan via `document.cookie` saat terjadi XSS), **`SameSite=Lax`** (melindungi dari pengiriman lintas situs tanpa izin), **`Path=/`**, serta **`Secure`** secara otomatis pada mode produksi (`HTTPS`).

### B. Algoritma Hash Kata Sandi dan Batas Panjang Kata Sandi
* **Algoritma Hash Kata Sandi:** Menggunakan fungsi *key derivation* lambat bawaan Better Auth yaitu **`scrypt`** dengan ***salt* acak unik per pengguna** (tersimpan di kolom `Account.password` pada tabel `account`), sesuai rekomendasi *OWASP Password Storage Cheat Sheet* dan *OWASP A07:2025 Authentication Failures*. Tidak ada kata sandi teks asli, enkripsi dua arah, ataupun fungsi hash cepat (`MD5`/`SHA-256`) yang dipakai untuk menyimpan kata sandi, dan endpoint `GET /api/v1/pengguna` hanya memilih DTO minimal (`id`, `name`, `email`, `role`) tanpa pernah mengekspos hash maupun token.
* **Batas Panjang & Pesan Galat Netral:** Panjang kata sandi dibatasi **`8` sampai `128` karakter** (`minPasswordLength: 8`, `maxPasswordLength: 128`), divalidasi ganda oleh Zod 4 (`SkemaDaftar` & `SkemaMasuk`). Kegagalan masuk selalu mengembalikan pesan netral yang identik — **`"Email atau kata sandi salah."`** — baik untuk alamat email yang belum terdaftar maupun kata sandi yang keliru, guna mencegah enumerasi akun terdaftar.

### C. Cara Akun `ADMIN` Dibuat dan Alasan `role` Tidak Dapat Diisi dari Input
* **Penguncian Kolom `role` (`input: false`):** Pada [src/lib/auth.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/auth.ts), kolom `role` didefinisikan melalui `user.additionalFields.role` dengan `type: ["PENGGUNA", "VERIFIKATOR", "ADMIN"]`, `defaultValue: "PENGGUNA"`, dan **`input: false`**. Di lapis kedua, `SkemaDaftar` (Zod) hanya menerima `{ name, email, password }` sehingga membuang kunci asing apa pun dari `FormData`. Di lapis ketiga, Data Access Layer ([src/lib/dal.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/dal.ts)) memetakan setiap nilai peran kosong atau tak dikenal kembali ke hak terkecil (`"PENGGUNA"`). Jika `role` diizinkan diisi dari input klien, penyerang dapat melakukan serangan ***mass assignment* / injeksi peran** dengan mengirim `{"role":"ADMIN"}` ke `/api/auth/sign-up/email` untuk mengambil alih hak `Tetua Adat` (`ADMIN`).
* **Pembuatan Akun `ADMIN`:** Formulir pendaftaran umum (`/daftar`) tidak pernah dapat menghasilkan akun `ADMIN`. Peningkatan peran hanya dapat dijalankan oleh pengelola sistem di sisi server melalui skrip khusus [prisma/jadikan-admin.ts](../../Pengembangan%20Aplikasi%20Web/prisma/jadikan-admin.ts):
  ```text
  $ npx tsx prisma/jadikan-admin.ts admin@contoh.test
  Peran diperbarui: { email: 'admin@contoh.test', role: 'ADMIN' }
  ```

---

## 2. Matriks Akses

### A. Tabel Izin `resource:aksi` × Tamu dan Tiga Peran Produk
Matriks akses ditulis sebagai struktur data bertipe ketat (`as const satisfies Record<string, readonly Peran[]>`) pada [src/lib/otorisasi.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/otorisasi.ts) dan disalin pula ke [docs/keamanan.md](../keamanan.md). Salah ketik nama izin pada `boleh(p, ...)` langsung tertolak saat kompilasi `npx tsc --noEmit`:

| Izin (`resource:aksi`) | Operasi / Endpoint pada **TanahKita** | Tamu | `PENGGUNA` *(Pemohon Adat)* | `VERIFIKATOR` *(Verifikator Adat)* | `ADMIN` *(Tetua Adat)* |
| :--- | :--- | :-: | :-: | :-: | :-: |
| `item:baca-publik` | `/katalog`, `GET /api/v1/item`, `GET /api/v1/item/{id}`, `GET /api/v1/cuaca` | Ya | Ya | Ya | Ya |
| `item:baca-milik` | `/dasbor` (`daftarItemMilik` difilter `cakupanItem(p)`) | `401` | Ya *(milik sendiri)* | Ya *(milik sendiri)* | Ya *(semua item)* |
| `item:buat` | `POST /api/v1/item`, Server Action `buatItem` & `simpanUlayatAction` | `401` | Ya | Ya | Ya |
| `item:ubah-milik` | `PATCH /api/v1/item/{id}` & `ubahItem` (milik sendiri) | `401` | Ya | Ya | Ya |
| `item:hapus-milik` | `DELETE /api/v1/item/{id}` & `hapusItem` (milik sendiri) | `401` | Ya | Ya | Ya |
| `item:kelola-semua` | `PATCH` / `DELETE /api/v1/item/{id}` & `hapusItem` (**milik orang lain**) | `401` | `404` | `404` | Ya |
| `ulasan:baca` | `GET /api/v1/item/{id}/ulasan` | Ya | Ya | Ya | Ya |
| `ulasan:buat` | Server Action `tambahUlasan` | `401` | Ya | Ya | Ya |
| `ulasan:kelola-milik` | Server Action `ubahUlasan` & `hapusUlasan` (milik sendiri) | `401` | Ya | Ya | Ya |
| `ulasan:kelola-semua` | Server Action `ubahUlasan` & `hapusUlasan` (**milik orang lain**) | `401` | `404` | Ya | Ya |
| `pengguna:lihat` | `GET /api/v1/pengguna` (daftar akun terdaftar) | `401` | `403` | `403` | Ya |
| `pengguna:ubah-peran` | Pengubahan peran pengguna (`/admin/pengguna` / skrip server) | `401` | `403` | `403` | Ya |

### B. Aturan Kepemilikan Objek dan Kode Status Setiap Penolakan
* **Kolom Penyimpan Pemilik:** Tabel `Item` menyimpan pemilik pada kolom `pemilikId` (`String?`, berindeks `@@index([pemilikId])`, berelasi ke `User.id`). Kolom dibuat opsional (`String?`) agar migrasi terhadap 6 data benih wilayah ulayat dari Modul 6 berjalan mulus; baris tanpa `pemilikId` hanya dapat diubah/dihapus oleh `ADMIN`. Saat pembuatan item baru (`buatItemMilik`), `pemilikId` **selalu diisi dari `p.id` hasil sesi DAL**, tidak pernah dari input formulir atau body JSON.
* **Filter Kueri `cakupanItem(p)`:** Fungsi `cakupanItem(p)` mengembalikan `{}` bagi `ADMIN` (pemegang `item:kelola-semua`) dan `{ pemilikId: p.id }` bagi peran lainnya. Filter ini langsung disatukan ke klausa `where` Prisma pada `findMany`, `findFirst`, `updateMany`, dan `deleteMany`.
* **Kode Status Penolakan:**
  * **`401 Unauthorized`** (`application/problem+json`): Permintaan tanpa sesi atau sesi tidak sah/kedaluwarsa (`ambilSesi()` mengembalikan `null`).
  * **`403 Forbidden`** (`application/problem+json`): Sesi pengguna valid, tetapi perannya tidak memiliki izin pada matriks RBAC (`!boleh(p, izin)`).
  * **`404 Not Found`** (`application/problem+json`): Objek memang tidak ada **atau** objek milik pengguna lain sehingga terfilter keluar oleh `cakupanItem(p)` (`count === 0`).

---

## 3. Penegakan di Server

### A. Daftar Pintu Masuk Beserta Pemeriksaan Sesi, Izin, dan Kepemilikan

| Jenis Pintu Masuk | Lokasi / Rute | Pemeriksaan Sesi (DAL) | Pemeriksaan Izin (RBAC) | Pemeriksaan Kepemilikan (Kueri) |
| :--- | :--- | :--- | :--- | :--- |
| **Halaman Server** | `/dasbor` ([src/app/dasbor/page.tsx](../../Pengembangan%20Aplikasi%20Web/src/app/dasbor/page.tsx)) | `await sesiWajib()` di dalam `<Suspense>` (redirect ke `/masuk` bila `null`) | Semua peran login diizinkan membuka dasbor pribadinya | `daftarItemMilik(p)` memfilter `where: cakupanItem(p)` |
| **Halaman Server** | `/katalog/tambah` ([src/app/katalog/tambah/page.tsx](../../Pengembangan%20Aplikasi%20Web/src/app/katalog/tambah/page.tsx)) | `await ambilSesi()` di dalam `<Suspense>` | `item:buat` saat submit aksi | Menyimpan `pemilikId: sesi.id` |
| **Server Action** | `buatItem` ([src/app/dasbor/actions.ts](../../Pengembangan%20Aplikasi%20Web/src/app/dasbor/actions.ts)) | `const p = await ambilSesi()` (tolak bila `!p`) | `boleh(p, "item:buat")` | `buatItemMilik(p, data)` mengikat `pemilikId: p.id` (mengabaikan input `pemilikId` dari klien) |
| **Server Action** | `hapusItem` ([src/app/dasbor/actions.ts](../../Pengembangan%20Aplikasi%20Web/src/app/dasbor/actions.ts)) | `const p = await ambilSesi()` (tolak bila `!p`) | Diizinkan dalam cakupan pemilik / `ADMIN` | `hapusItemMilik(p, id)` → `deleteMany({ where: { id, ...cakupanItem(p) } })` |
| **Route Handler** | `POST /api/v1/item` ([src/app/api/v1/item/route.ts](../../Pengembangan%20Aplikasi%20Web/src/app/api/v1/item/route.ts)) | `ambilSesi()` → `401` bila `!p` | `boleh(p, "item:buat")` → `403` bila ditolak | `buatItemMilik(p, hasil.data)` mengisi `pemilikId: p.id` |
| **Route Handler** | `PATCH /api/v1/item/{id}` ([src/app/api/v1/item/[id]/route.ts](../../Pengembangan%20Aplikasi%20Web/src/app/api/v1/item/%5Bid%5D/route.ts)) | `ambilSesi()` → `401` bila `!p` | `item:kelola-semua` bagi `ADMIN`, milik sendiri bagi peran lain | `ubahItemMilik(p, id, data)` → `updateMany({ where: { id, ...cakupanItem(p) } })`, `0` baris → `404` |
| **Route Handler** | `DELETE /api/v1/item/{id}` ([src/app/api/v1/item/[id]/route.ts](../../Pengembangan%20Aplikasi%20Web/src/app/api/v1/item/%5Bid%5D/route.ts)) | `ambilSesi()` → `401` bila `!p` | `item:kelola-semua` bagi `ADMIN`, milik sendiri bagi peran lain | Cek `findFirst({ where: { id, ...cakupanItem(p) } })` & `hapusItemMilik(p, id)` → `404` bila bukan pemilik |
| **Route Handler** | `GET /api/v1/pengguna` ([src/app/api/v1/pengguna/route.ts](../../Pengembangan%20Aplikasi%20Web/src/app/api/v1/pengguna/route.ts)) | `ambilSesi()` → `401` bila `!p` | `boleh(p, "pengguna:lihat")` → `403` bila bukan `ADMIN` | Hanya mengembalikan DTO minimal (`id`, `name`, `email`, `role`) |

### B. Peran `proxy.ts` dan Hasil Uji Cookie Palsu
Berkas [src/proxy.ts](../../Pengembangan%20Aplikasi%20Web/src/proxy.ts) menggunakan `getSessionCookie(request)` dari `"better-auth/cookies"` pada `matcher: ["/dasbor/:path*", "/admin/:path*", "/katalog/tambah"]` (tanpa memasukkan `/masuk`, `/daftar`, atau `/api/auth` agar bebas *redirect loop*). Fungsinya murni **pengalihan optimistik** tanpa kueri basis data:
1. **Tanpa cookie sama sekali:** Permintaan `GET /dasbor` langsung dialihkan cepat oleh `proxy.ts` (`HTTP/1.1 307 Temporary Redirect` ke `location: /masuk?dari=%2Fdasbor`).
2. **Dengan cookie palsu (`Cookie: better-auth.session_token=palsu`):** Sesuai peringatan dokumentasi Better Auth (*"THIS IS NOT SECURE"*) dan pelajaran dari kasus **`CVE-2025-29927`**, `proxy.ts` meloloskan permintaan karena hanya memeriksa keberadaan nama cookie. Namun, saat komponen server `DaftarMilik` di `/dasbor` memanggil `sesiWajib()` pada `src/lib/dal.ts`, pemanggilan `auth.api.getSession` ke tabel `session` PostgreSQL mengembalikan `null`, sehingga **DAL tetap memblokir akses dan mengalihkan ke `/masuk` (`NEXT_REDIRECT;replace;/masuk;307;`)** tanpa membocorkan satu pun data wilayah ulayat.

---

## 4. Bukti Uji Akses Tidak Sah

### A. Tabel Skenario Uji Akses Tidak Sah & Matriks Peran (20 Skenario Baru Modul 10 + 22 Uji Modul 9)

| No | Peran / Sesi | Permintaan / Aksi yang Diuji | Status / Hasil Diharapkan | Status / Hasil Aktual | Hasil |
| :-: | :--- | :--- | :-: | :-: | :-: |
| **1** | Tamu (`null`) | `DELETE /api/v1/item/{id}` (item milik A) | `401` | `401` | **Lulus** |
| **2** | `PENGGUNA` B (`uji-b`) | `DELETE /api/v1/item/{id}` milik A (**IDOR**) | `404` | `404` | **Lulus** |
| **3** | `VERIFIKATOR` | `DELETE /api/v1/item/{id}` milik A (**IDOR**) | `404` | `404` | **Lulus** |
| **4** | `PENGGUNA` A (pemilik) | `DELETE /api/v1/item/{id}` milik sendiri | `204` | `204` | **Lulus** |
| **5** | `ADMIN` | `DELETE /api/v1/item/{id}` milik A (melewati kepemilikan) | `204` | `204` | **Lulus** |
| **6** | Tamu (`null`) | `PATCH /api/v1/item/{id}` (item milik A) | `401` | `401` | **Lulus** |
| **7** | `PENGGUNA` B (`uji-b`) | `PATCH /api/v1/item/{id}` milik A (**IDOR**) | `404` | `404` | **Lulus** |
| **8** | `PENGGUNA` A (pemilik) | `PATCH /api/v1/item/{id}` milik sendiri | `200` | `200` | **Lulus** |
| **9** | `ADMIN` | `PATCH /api/v1/item/{id}` milik A | `200` | `200` | **Lulus** |
| **10** | Tamu (`null`) | `POST /api/v1/item` | `401` (`problem+json`) | `401` | **Lulus** |
| **11** | Tamu (`null`) | `GET /api/v1/pengguna` | `401` (`problem+json`) | `401` | **Lulus** |
| **12** | `PENGGUNA` A | `GET /api/v1/pengguna` | `403` (`problem+json`) | `403` | **Lulus** |
| **13** | `VERIFIKATOR` | `GET /api/v1/pengguna` | `403` (`problem+json`) | `403` | **Lulus** |
| **14** | `ADMIN` | `GET /api/v1/pengguna` (DTO minimal tanpa `password`) | `200` | `200` | **Lulus** |
| **15** | Tamu (`null`) | Server Action `hapusItem` dipanggil langsung | `"Silakan masuk terlebih dahulu."` (`sisa = 1`) | Sesuai (`sisa = 1`) | **Lulus** |
| **16** | `PENGGUNA` B (`uji-b`) | Server Action `hapusItem` pada ID milik A (**IDOR**) | `"Item tidak ditemukan."` (`sisa = 1`) | Sesuai (`sisa = 1`) | **Lulus** |
| **17** | `PENGGUNA` A (pemilik) | Server Action `hapusItem` pada ID milik sendiri | `"Item dihapus."` (`sisa = 0`) | Sesuai (`sisa = 0`) | **Lulus** |
| **18** | `ADMIN` | Server Action `hapusItem` pada ID milik A | `"Item dihapus."` (`sisa = 0`) | Sesuai (`sisa = 0`) | **Lulus** |
| **19** | Tamu (`null`) | Server Action `buatItem` dipanggil langsung | `"Silakan masuk terlebih dahulu."` (`count = 1`) | Sesuai (`count = 1`) | **Lulus** |
| **20** | `PENGGUNA` B (`uji-b`) | Server Action `buatItem` + injeksi `pemilikId = A.id` di `FormData` | Tersimpan dengan `pemilikId === B.id` | `pemilikId === "uji-b"` | **Lulus** |

### B. Keluaran `npx vitest run` (Seluruh 42 Uji Lulus)
```text
$ npm run test:run

 RUN  v5.1.2 .../Pengembangan Aplikasi Web

 ✓ tests/api/item.test.ts (7 tests) 264ms
 ✓ tests/api/item-id.test.ts (9 tests) 271ms
 ✓ tests/api/akses-item.test.ts (14 tests) 275ms
 ✓ tests/aksi/hapus-item.test.ts (6 tests) 248ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 32ms
 ✓ tests/api/cuaca.test.ts (2 tests) 28ms

 Test Files  6 passed (6)
      Tests  42 passed (42)
   Duration  3.24s
```

### C. Keluaran Uji Regresi Saat Filter Kepemilikan `cakupanItem` Dilepas Sementara
Fungsi `cakupanItem` pada `src/lib/otorisasi.ts` diubah sementara menjadi `return {}`, lalu Vitest dijalankan ulang:
```text
$ npx vitest run tests/api/akses-item.test.ts tests/aksi/hapus-item.test.ts

 FAIL  tests/aksi/hapus-item.test.ts > Server Action hapusItem dipanggil langsung > pengguna lain (IDOR)
AssertionError: expected 'Item dihapus.' to be 'Item tidak ditemukan.'

 FAIL  tests/api/akses-item.test.ts > DELETE /api/v1/item/{id} — matriks akses & anti-IDOR > pengguna lain — IDOR (404)
 FAIL  tests/api/akses-item.test.ts > DELETE /api/v1/item/{id} — matriks akses & anti-IDOR > verifikator bukan pemilik — IDOR (404)
AssertionError: expected 204 to be 404

 FAIL  tests/api/akses-item.test.ts > PATCH /api/v1/item/{id} — matriks akses & anti-IDOR > pengguna lain — IDOR (404)
AssertionError: expected 200 to be 404

 Test Files  2 failed (2)
      Tests  4 failed | 16 passed (20)
```
Keempat kegagalan eksplisit tersebut membuktikan bahwa uji benar-benar menangkap celah IDOR. Setelah `cakupanItem` dikembalikan semula, seluruh `20/20` uji Modul 10 (`42/42` total proyek) kembali lulus.

### D. Keluaran `curl` `401`, `403`, `200` dan Hasil Uji Injeksi `role=ADMIN`

#### 1. Verifikasi Endpoint Sesi Awal (`GET /api/auth/get-session`)
```http
$ curl -i http://localhost:3000/api/auth/get-session
HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json

null
```

#### 2. Uji Injeksi Peran (`role=ADMIN`) pada `POST /api/auth/sign-up/email`
```text
$ curl -i -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "Content-Type: application/json" \
  -H "Origin: http://localhost:3000" \
  -d '{"name":"Penyusup","email":"penyusup@contoh.test","password":"rahasia-uji-123","role":"ADMIN"}'

HTTP Status injeksi role=ADMIN: 200
Rekaman penyusup di DB PostgreSQL: { email: 'penyusup@contoh.test', role: 'PENGGUNA' }
```
*(Terbukti `input: false` pada `additionalFields.role` membuang properti `"role":"ADMIN"` dari body pendaftaran dan menyimpan akun dengan peran terendah `"PENGGUNA"`.)*

#### 3. Uji `curl` `401`, `403`, dan `200` pada `GET /api/v1/pengguna` *(nilai token cookie disamarkan)*
```http
# (a) Tanpa sesi -> 401 Unauthorized
$ curl -i http://localhost:3000/api/v1/pengguna
HTTP/1.1 401 Unauthorized
content-type: application/problem+json

{"type":"about:blank","title":"Unauthorized","status":401,"detail":"Silakan masuk terlebih dahulu."}

# (b) Sesi PENGGUNA (a@contoh.test) -> 403 Forbidden
$ curl -i http://localhost:3000/api/v1/pengguna -H "Cookie: better-auth.session_token=<disamarkan>"
HTTP/1.1 403 Forbidden
content-type: application/problem+json

{"type":"about:blank","title":"Forbidden","status":403,"detail":"Peran Anda tidak memiliki izin ini."}

# (c) Sesi ADMIN (admin@contoh.test) -> 200 OK (DTO minimal tanpa password/token)
$ curl -i http://localhost:3000/api/v1/pengguna -H "Cookie: better-auth.session_token=<disamarkan>"
HTTP/1.1 200 OK
content-type: application/json

{"data":[{"id":"IhG3VkOFGnaUhL8P7gncqSRPe4iOclTl","name":"Pemohon A","email":"a@contoh.test","role":"PENGGUNA"},{"id":"zQdClgkPpwpNi3r5IJ29EFkgMYbJuwLe","name":"Pemohon B","email":"b@contoh.test","role":"PENGGUNA"},{"id":"RcJiw1yN0oin1laQjzQH1RRyBP6uCeB3","name":"Tetua Admin","email":"admin@contoh.test","role":"ADMIN"},{"id":"olS2WQGVK512rx1yu3SV57wSJPY0dhHw","name":"Penyusup","email":"penyusup@contoh.test","role":"PENGGUNA"}]}
```

---

## 5. Keputusan Teknis

1. **Pemilihan `Better Auth 1.x` (`better-auth@1.7.30`) Dibanding `Auth.js v5` dan Konsekuensinya bagi Produk Bersama:**
   * Sejak September 2025, pengembangan Auth.js telah dikelola oleh tim Better Auth sementara paket `next-auth@beta` (v5) masih berstatus *beta*. Memilih **`better-auth@1.7.30`** memberikan rilis produksi yang stabil dengan integrasi langsung terhadap **Next.js `16.4.6`** (`toNextJsHandler`, `nextCookies()`, `getSessionCookie()`) dan **Prisma ORM `7.10.1` + PostgreSQL `18.6`** (`prismaAdapter`).
   * Bagi produk terintegrasi **TanahKita** (PAW, Kriptografi, dan Keamanan Komputasi & Siber), penyimpanan sesi di tabel `session` PostgreSQL (bukan JWT *stateless* tanpa tabel pencabutan) memungkinkan pencabutan sesi instan di sisi server saat terjadi pergantian hak akses, konsisten dengan kebijakan kata sandi lambat `scrypt` ber-*salt* unik per akun, serta menyatu mulus dengan fitur *rate limiting* dan *hooks* log keamanan pada Modul 11 berikutnya. Untuk menjaga kompatibilitas seluruh halaman Modul 5–9, `src/lib/sesi.ts` dijembatani agar otomatis membaca sesi Better Auth dari basis data.
2. **Pemilihan Status `404 Not Found` (Bukan `403 Forbidden`) untuk Objek Milik Pengguna Lain:**
   * Sesuai panduan *OWASP Authorization Cheat Sheet* dan *OWASP A01:2025 Broken Access Control*, jika server menjawab `403 Forbidden` saat `PENGGUNA` B mengirim `PATCH` atau `DELETE /api/v1/item/1` terhadap arsip milik `PENGGUNA` A, tetapi menjawab `404 Not Found` saat mengirim `/api/v1/item/999`, maka penyerang dapat melakukan ***ID enumeration*** (memetakan seluruh ID wilayah ulayat yang terdaftar milik marga lain).
   * Dengan memasukkan `...cakupanItem(p)` langsung ke klausa `where` Prisma (`updateMany` / `deleteMany` / `findFirst`) dan selalu mengembalikan **`404 Not Found`** setiap kali hasil kueri kosong (`count === 0`), server memastikan kueri secara struktural mustahil menyentuh baris milik orang lain sekaligus menyamakan respons antara objek tidak ada dan objek di luar cakupan kepemilikan. Status `403` tetap dipakai secara tepat pada penolakan berbasis peran di tingkat fitur/koleksi (seperti `GET /api/v1/pengguna`) yang tidak merujuk ID objek pribadi pengguna lain.

---

## 6. Kendala dan Penyelesaian

1. **Benturan Rute `/daftar` Antara Simulasi Web Crypto Milestone 1 dan Halaman Registrasi Akun Better Auth:**
   Pada struktur awal proyek, sudah terdapat berkas `src/app/daftar/page.tsx` untuk simulasi perhitungan SHA-256 sisi klien dari Milestone 1 (`v0.1`). Menambahkan `src/app/(auth)/daftar/page.tsx` akan memicu konflik dua halaman pada URL `/daftar` yang sama di App Router. Penyelesaiannya adalah memindahkan halaman simulasi Milestone 1 ke `src/app/klaim/simulasi/page.tsx` sehingga tidak ada fitur lama yang hilang, sementara `/daftar` dan `/masuk` melayani registrasi dan login akun Better Auth secara bersih.
2. **Isolasi Port PostgreSQL 18 Portabel SSD (`5433`) dan Pembersihan Cache Tipe Rute `.next/types`:**
   Pada perangkat pengujian, port standar `5432` sedang digunakan instans PostgreSQL lain, dan pemanggilan `pg_ctl` melalui `/bin/sh` terkena pembersihan `DYLD_LIBRARY_PATH` oleh SIP macOS. Penyelesaiannya adalah menjalankan proses `postgres` portabel 18.6 langsung dari SSD eksternal pada port `5433` dengan `DYLD_LIBRARY_PATH` eksplisit ke bundel `lib` lokal, serta menjalankan `npx next typegen` setelah pemindahan grup rute `(auth)` agar validator tipe rute `.next/types` sinkron (`0` galat TypeScript).
3. **Kendala *Foreign Key* `Item.pemilikId -> user.id` pada Rangkaian Uji Modul 9:**
   Setelah `POST /api/v1/item` diperbarui untuk memanggil `buatItemMilik(p, data)` yang mengisi `pemilikId: p.id`, uji Modul 9 (`tests/api/item.test.ts`) memerlukan baris pengguna pemilik yang sah di tabel `user` pada basis data `produk_test`. Penyelesaiannya adalah menambahkan tiruan `vi.mock("@/lib/dal")` beserta `prisma.user.upsert` untuk akun sintetis `uji-modul9@contoh.test` di `beforeEach`, sehingga seluruh 22 uji Modul 9 dan 20 uji baru Modul 10 (`42` uji total) berjalan harmonis tanpa melanggar *foreign key* PostgreSQL.

---

## 7. Catatan Pemanfaatan AI

* **Alat yang digunakan:** Antigravity AI Coding Assistant (Google DeepMind) pada Antigravity IDE.
* **Perintah utama:**
  1. Memasang `better-auth@1.7.30` pada proyek `Pengembangan Aplikasi Web/`, mengonfigurasi `src/lib/auth.ts` (`additionalFields.role` dengan `input: false`) dan `src/app/api/auth/[...all]/route.ts`, serta menerapkan migrasi Prisma `auth-dan-pemilik` (`User`, `Session`, `Account`, `Verification`, dan `Item.pemilikId`) ke basis data pengembangan (`produk`) maupun basis data uji (`produk_test`).
  2. Membangun Server Action `daftar`, `masuk`, `keluar` (`src/app/(auth)/actions.ts`), halaman `/daftar` & `/masuk`, `TombolKeluar`, matriks akses `src/lib/otorisasi.ts`, Data Access Layer `src/lib/dal.ts`, pengalihan optimistik `src/proxy.ts`, serta halaman `/dasbor` dalam `<Suspense>`.
  3. Melindungi Server Actions (`buatItem`, `hapusItem`) dan Route Handlers (`POST /api/v1/item`, `PATCH`/`DELETE /api/v1/item/[id]`, serta `GET /api/v1/pengguna`), menyusun 20 uji akses tidak sah Vitest (`tests/api/akses-item.test.ts` & `tests/aksi/hapus-item.test.ts`), menjalankan uji regresi pelepasan `cakupanItem` dan uji `curl`, serta menyusun `docs/keamanan.md` dan `docs/praktikum/modul-10.md`.
* **Bagian yang digunakan dan disesuaikan:**
  * Matriks akses diperluas menjadi tiga peran sesuai domain **TanahKita** (`PENGGUNA`, `VERIFIKATOR`, `ADMIN`) dan disatukan dengan modul `src/lib/sesi.ts` agar halaman `/katalog/tambah` dan `/katalog/[id]` ikut mengenali sesi Better Auth; handler `DELETE /api/v1/item/[id]` disusun memeriksa `cakupanItem(p)` lebih dulu sebelum memeriksa relasi `Ulasan` (`409`) agar item milik pengguna lain yang memiliki ulasan tetap dijawab `404` tanpa membocorkan status relasinya.
* **Cara memverifikasi secara mandiri:**
  1. Menjalankan `npm run test:run` dan memastikan seluruh **6 berkas uji (`42/42` pengujian)** lulus tanpa menyentuh data benih basis data pengembangan (`6` wilayah ulayat).
  2. Mengubah sementara `cakupanItem` menjadi `return {}` dan memverifikasi keempat uji IDOR di `akses-item.test.ts` & `hapus-item.test.ts` langsung gagal (`expected 204 to be 404`, `expected 200 to be 404`, `expected 'Item dihapus.' to be 'Item tidak ditemukan.'`), lalu mengembalikannya hingga seluruh uji kembali hijau.
  3. Menguji langsung server lokal dengan `curl -i`: `GET /api/auth/get-session` (`null`), pendaftaran & promosi `admin@contoh.test` via `prisma/jadikan-admin.ts`, injeksi `"role":"ADMIN"` pada `/api/auth/sign-up/email` (tersimpan tetap sebagai `"PENGGUNA"`), pemanggilan `GET /api/v1/pengguna` (`401` tanpa sesi, `403` sebagai `PENGGUNA`, `200` DTO minimal sebagai `ADMIN`), serta uji cookie palsu `better-auth.session_token=palsu` pada `/dasbor` (ditolak oleh `sesiWajib()` di DAL).
  4. Menjalankan `npx tsc --noEmit` (`0` galat), `npm run lint` (`0` galat/peringatan), `npm run build`, serta memeriksa `git status` untuk memastikan `.env`, `.env.local`, `.env.test`, dan nilai token sesi tidak pernah masuk ke repositori.
