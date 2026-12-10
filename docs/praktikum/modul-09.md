# Dokumen Teknis Modul 9 — Konsumsi Layanan dan Pengujian API

* **Nama/NIM**     : Yosafat Jacobus / 105224016
* **Repositori**   : [https://github.com/yosafatjac/tanahkita](https://github.com/yosafatjac/tanahkita)
* **Branch kerja** : `praktikum/modul-09` (digabungkan ke `main`)
* **Pull request** : [https://github.com/yosafatjac/tanahkita/pull/19](https://github.com/yosafatjac/tanahkita/pull/19) (`MERGED`)
* **Produk**       : **TanahKita** — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua (Kabupaten Mimika)

---

## 1. Layanan Eksternal

### A. Identitas Layanan & Ketentuan Pemakaian
* **Nama Layanan:** **Open-Meteo Weather Forecast API (`v1`)**
* **URL Dokumentasi:** [https://open-meteo.com/en/docs](https://open-meteo.com/en/docs) (endpoint dasar: `https://api.open-meteo.com/v1/forecast`)
* **Data yang Diambil:** Suhu udara permukaan 2 meter terkini (`current.temperature_2m`, dipetakan ke `suhuC` dalam `°C`) dan stempel waktu pengukuran (`current.time`, dipetakan ke `waktu` pada zona waktu `Asia/Jayapura` / WIT) untuk koordinat wilayah **Kabupaten Mimika, Papua Tengah** (`latitude = -4.55`, `longitude = 136.89`). Data suhu ini membantu Tetua Adat dan Verifikator Adat memantau kondisi lapangan saat merencanakan peninjauan patok batas ulayat pada halaman `/katalog`.
* **Ketentuan Pemakaian:** Gratis untuk penggunaan akademik/nonkomersial **tanpa kunci API**, dengan batas wajar di bawah `10.000` permintaan/hari (`< 5.000`/jam dan `< 600`/menit). Pengujian otomatis **tidak memanggil layanan asli** (diarahkan ke domain `.invalid` RFC 6761 dan diganti dengan tiruan Vitest).

### B. Variabel Lingkungan & Isi `.env.example`
Variabel lingkungan disimpan tanpa awalan `NEXT_PUBLIC_` agar hanya dapat dibaca di sisi server (`process.env`). Berkas `.env.local` dan `.env.test` diabaikan oleh `.gitignore`, sedangkan [Pengembangan Aplikasi Web/.env.example](../../Pengembangan%20Aplikasi%20Web/.env.example) ikut di-*commit* hanya berisi nama variabel tanpa nilai rahasia:

```dotenv
# .env.example (Di-commit ke repositori, tanpa nilai rahasia asli)
DATABASE_URL=
CUACA_API_URL=
CUACA_API_KEY=
DEMO_EMAIL=
DEMO_KATA_SANDI=
```

### C. Batas Waktu, Validasi Zod, dan Fallback (`src/lib/eksternal/cuaca.ts`)
Modul [cuaca.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/eksternal/cuaca.ts) diproteksi dengan `import "server-only"` agar *build* langsung gagal jika tidak sengaja diimpor oleh *Client Component*:
1. **Batas Waktu (*Timeout*):** `fetch(url, { signal: AbortSignal.timeout(3000) })` membatalkan permintaan otomatis setelah **3 detik** dengan `DOMException` bernama `TimeoutError`.
2. **Pemeriksaan Status HTTP:** Memeriksa `if (!res.ok)` karena `fetch()` tidak menolak Promise pada status `4xx`/`5xx`.
3. **Validasi Kontrak Respons:** Menguji payload JSON penyedia melalui `SkemaCuaca.safeParse(...)` (Zod 4) sebelum nilai dipakai.
4. **Fallback Aman:** Seluruh cabang kegagalan mencatat pesan ringkas ke `console.error` di server lalu mengembalikan **`null`** tanpa melempar galat. Route Handler [src/app/api/v1/cuaca/route.ts](../../Pengembangan%20Aplikasi%20Web/src/app/api/v1/cuaca/route.ts) menerjemahkan `null` menjadi **`503 Service Unavailable`** berformat **Problem Details (RFC 9457)**, sementara data sukses dikirim dengan header `Cache-Control: no-store`.

### D. Keluaran Aktual `curl -i GET /api/v1/cuaca` (Kondisi `200` dan `503`)

#### 1. Kondisi Normal (`200 OK` — Open-Meteo Aktif)
```http
$ curl -i http://localhost:3000/api/v1/cuaca
HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json

{"suhuC":29,"waktu":"2026-11-30T13:30"}
```

#### 2. Kondisi Gagal (`503 Service Unavailable` — `CUACA_API_URL=https://api.open-meteo.invalid/v1/forecast`)
```http
$ curl -i http://localhost:3001/api/v1/cuaca
HTTP/1.1 503 Service Unavailable
content-type: application/problem+json

{"type":"about:blank","title":"Service Unavailable","status":503,"detail":"Layanan cuaca wilayah Mimika belum dapat dihubungi. Coba lagi beberapa saat."}
```
*(Log terminal server mencatat: `cuaca: gagal TypeError`.)*

---

## 2. Strategi Cache

### A. Isi `next.config.ts` (*Cache Components* Next.js 16.4)
Berkas [next.config.ts](../../Pengembangan%20Aplikasi%20Web/next.config.ts) mengaktifkan *Cache Components* dan *Partial Prefetching* pada **Next.js `16.4.6`**:

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
```

Fungsi pembantu data bersama ditempatkan pada [src/lib/layanan/item.ts](../../Pengembangan%20Aplikasi%20Web/src/lib/layanan/item.ts) menggunakan direktif `"use cache"`, `cacheLife("hours")`, dan `cacheTag("item")`, serta menyimpan stempel `diambilPada` agar waktu pengisian *cache* dapat diamati pada `/katalog`. Hasil `npm run build` mengonfirmasi rute `/katalog` berstatus **`◐ (Partial Prerender)`** dengan **`Revalidate: 1h`** dan **`Expire: 1d`**.

### B. Tabel Pengelompokan Data, Profil `cacheLife`, Tag, dan Pembatalan

| Data Produk **TanahKita** | Kategori Data | Masuk Cache Bersama? | Profil `cacheLife` | Nama `cacheTag` | Fungsi Pembatalan Setelah Mutasi |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Daftar katalog wilayah ulayat publik** (`daftarItemPublik()` pada `/katalog` & ringkasan `/`) | **Bersama** | **Ya** (`"use cache"`) | `"hours"` *(stale 5m, revalidate 1h, expire 1d)* | `"item"` | `revalidateTag("item", "max")` pada Route Handler `POST`, `PATCH`, `DELETE` |
| **Detail wilayah ulayat & ulasan saksi pada `/katalog/[id]`** (`ambilItem(id)`) | **Campuran** *(data publik + kontrol aksi RBAC)* | **Tidak** *(dirender per permintaan di dalam batas `katalog/[id]/loading.tsx`)* | — | — | `revalidatePath("/katalog/${id}")` & `revalidatePath("/katalog")` |
| **Sesi autentikasi & peran pengguna** (`ambilSesi()` dari cookie `HttpOnly` `sesi`) | **Per pengguna** | **Tidak** | — | — | Dibaca saat permintaan (di luar cache bersama) |
| **Kontrol hak akses personal RBAC/ABAC** (hak sunting/hapus ulasan saksi & form tambah) | **Per pengguna** | **Tidak** | — | — | Dievaluasi per permintaan berdasarkan sesi aktif |
| **Suhu terkini Kabupaten Mimika** (`KartuCuaca` & `GET /api/v1/cuaca`) | **Dinamis *real-time*** | **Tidak** | — (`no-store`) | — | Dirender per permintaan di dalam `<Suspense>` (`await connection()`) |

### C. Hasil Pengamatan Waktu `"Data diambil pukul ... WIB"` Sebelum dan Sesudah `PATCH`

Pengamatan dilakukan pada server Next.js 16.4 tanpa mengubah berkas kode agar *cache* tidak terhapus oleh *Fast Refresh*:

| Pengamatan | Aksi yang Dilakukan | Tampilan `"Data diambil pukul ... WIB"` | Perilaku yang Teramati |
| :---: | :--- | :---: | :--- |
| **Waktu 1** | Buka `http://localhost:3000/katalog` (muat awal #1) | **`11.38.12 WIB`** | *Cache* terisi pertama kali melalui `daftarItemPublik()` dengan tag `"item"`. |
| **Waktu 2** | Muat ulang `/katalog` ke-#2 dan ke-#3 berturut-turut sebelum mutasi | **`11.38.12 WIB`** *(tetap sama)* | Katalog disajikan langsung dari *Cache Components* tanpa menjalankan ulang kueri Prisma pada setiap muat ulang. |
| *Mutasi* | Kirim `PATCH /api/v1/item/1` (`{"judul":"Kawasan Ulayat Lembah Nemangkawi (Diperbarui)"}`) → `200 OK` | — | Handler memanggil `revalidateTag("item", "max")`, menandai entri bertag `"item"` sebagai basi (*stale*). |
| **Waktu 3** | Muat ulang `/katalog` **pertama kali** sesudah `PATCH` | **`11.38.12 WIB`** *(masih data lama)* | Sesuai pola *stale-while-revalidate* profil `"max"`, pengunjung langsung menerima data lama tanpa menunggu sambil Next.js mengambil ulang data baru di latar belakang. |
| **Waktu 4** | Muat ulang `/katalog` **kedua kali** sesudah `PATCH` | **`11.38.57 WIB`** *(waktu & judul baru tampil)* | Entri *cache* telah selesai diperbarui di latar belakang; judul baru dan waktu pengambilan baru (`11.38.57 WIB`) tampil konsisten. |

*(Setelah pengamatan selesai, judul Item #1 dikembalikan ke `"Kawasan Ulayat Lembah Nemangkawi"` melalui `PATCH`.)*

---

## 3. Kondisi Antarmuka

Seluruh tiga kondisi antarmuka yang diwajibkan pada `/katalog` (ditambah kondisi normal saat layanan cuaca aktif) telah diuji dan didokumentasikan:

### A. Kondisi Memuat (`src/app/katalog/loading.tsx`)
Kerangka halaman (*skeleton*) dengan `role="status"`, `aria-busy="true"`, teks `sr-only` *"Memuat katalog…"*, dan `animate-pulse` tampil menyerupai tata letak grid 3 kolom katalog selama segmen menunggu data (pembungkus memakai `<div>` karena `src/app/layout.tsx` sudah menyediakan elemen `<main id="konten-utama">`):

![Kondisi Memuat (Skeleton loading.tsx pada Segmen Katalog)](./screenshoot/modul-09/01_kondisi_memuat_loading.png)

### B. Kondisi Sebagian (`KartuCuaca` Gagal, Katalog Tetap Berfungsi)
Saat `CUACA_API_URL` diarahkan ke `https://api.open-meteo.invalid/v1/forecast`, `ambilCuaca()` mengembalikan `null`. Komponen `KartuCuaca` di dalam `<Suspense>` menampilkan pesan kuning `role="status"` (*"Data suhu wilayah Mimika belum tersedia. Katalog tetap dapat digunakan."*), sedangkan seluruh kartu wilayah ulayat tetap tampil utuh:

![Kondisi Sebagian — Layanan Cuaca Gagal namun Daftar Katalog Tetap Dapat Digunakan](./screenshoot/modul-09/02_kondisi_sebagian_cuaca_gagal.png)

*(Pembanding kondisi normal saat Open-Meteo aktif menampilkan suhu `29 °C` beserta waktu cache `Data diambil pukul 11.38.59 WIB`: [04_katalog_cuaca_aktif.png](./screenshoot/modul-09/04_katalog_cuaca_aktif.png).)*

### C. Kondisi Galat (`src/app/katalog/error.tsx` dengan Tombol `Coba lagi`)
Saat disimulasikan galat tak terduga `throw new Error("uji error.tsx")` pada `HalamanKatalog`, batas galat Client Component [error.tsx](../../Pengembangan%20Aplikasi%20Web/src/app/katalog/error.tsx) menangkapnya dengan `role="alert"`, mencatat `console.error("galat katalog", error.digest)` di dalam `useEffect`, menampilkan `Kode Digest` (`2939068921`) bersama pesan aman *"Periksa koneksi Anda, lalu coba lagi."*, serta menyediakan tombol **`Coba lagi`** yang memanggil `retry()` *(tangkapan layar mode produksi `next start` di bawah memperlihatkan penyamaran otomatis pesan internal oleh Next.js menjadi galat generik React `#441` + `Kode Digest: 2939068921` sebelum teks pesan disederhanakan)*:

![Kondisi Galat — Batas error.tsx Menampilkan Kode Digest dan Tombol Coba Lagi](./screenshoot/modul-09/03_kondisi_galat_error_tsx.png)

---

## 4. Pengujian API

### A. Tabel Rencana & Hasil Uji Otomatis Vitest (Berdasarkan `docs/api/openapi.yaml`)
Seluruh **7 operasi endpoint** pada [docs/api/openapi.yaml](../api/openapi.yaml) diuji pada basis data khusus uji **`produk_test`** (`fileParallelism: false`) dan layanan tiruan dengan total **22 kasus uji otomatis**:

| No | Endpoint (`Metode` + `Path`) | Berkas Uji | Skenario Uji | Status Harapan (`openapi.yaml`) | Status Aktual | Hasil |
| :-: | :--- | :--- | :--- | :-: | :-: | :-: |
| **1** | `GET /api/v1/item` | `tests/api/item.test.ts` | Daftar item terpaginasi (`?halaman=1&batas=10`) berisi 1 item sintetis + `meta` | `200` | `200` | **Lulus** |
| **2** | `GET /api/v1/item` | `tests/api/item.test.ts` | Parameter kueri melanggar batas maksimum (`?batas=500`) | `400` (`problem+json`) | `400` | **Lulus** |
| **3** | `POST /api/v1/item` | `tests/api/item.test.ts` | Membuat wilayah ulayat valid + header `Location` + `revalidateTag("item", "max")` | `201` | `201` | **Lulus** |
| **4** | `POST /api/v1/item` | `tests/api/item.test.ts` | Body bukan JSON valid (`"{rusak"`) | `400` (`problem+json`) | `400` | **Lulus** |
| **5** | `POST /api/v1/item` | `tests/api/item.test.ts` | JSON valid tetapi `judul` kosong (`""`) — `revalidateTag` tidak dipanggil | `422` (`problem+json`) | `422` | **Lulus** |
| **6** | `POST /api/v1/item` | `tests/api/item.test.ts` | JSON valid tetapi `kategori` di luar enum (`"transportasi"`) | `422` (`problem+json`) | `422` | **Lulus** |
| **7** | `POST /api/v1/item` | `tests/api/item.test.ts` | `judul` duplikat dengan item yang sudah ada (`P2002`) | `409` (`problem+json`) | `409` | **Lulus** |
| **8** | `GET /api/v1/item/{id}` | `tests/api/item-id.test.ts` | Mengambil detail item dengan `id` valid yang tersedia | `200` | `200` | **Lulus** |
| **9** | `GET /api/v1/item/{id}` | `tests/api/item-id.test.ts` | Mengambil detail item dengan `id` tidak terdaftar (`999999`) | `404` (`problem+json`) | `404` | **Lulus** |
| **10** | `GET /api/v1/item/{id}` | `tests/api/item-id.test.ts` | Parameter `id` bukan bilangan bulat positif (`"abc"`) | `400` (`problem+json`) | `400` | **Lulus** |
| **11** | `PATCH /api/v1/item/{id}` | `tests/api/item-id.test.ts` | Pembaruan parsial valid (`{"tersedia": false}`) + `revalidateTag("item", "max")` | `200` | `200` | **Lulus** |
| **12** | `PATCH /api/v1/item/{id}` | `tests/api/item-id.test.ts` | Body kosong `{}` maupun `{"judul": ""}` ditolak & `revalidateTag` tidak dipanggil | `422` (`problem+json`) | `422` | **Lulus** |
| **13** | `DELETE /api/v1/item/{id}` | `tests/api/item-id.test.ts` | Hapus item tanpa relasi (`204` + `revalidateTag`), lalu `DELETE` & `GET` ulang (`404`) | `204` → `404` | `204` → `404` | **Lulus** |
| **14** | `DELETE /api/v1/item/{id}` | `tests/api/item-id.test.ts` | Menolak penghapusan item yang masih memiliki baris anak `Ulasan` (`onDelete: Restrict`) | `409` (`problem+json`) | `409` | **Lulus** |
| **15** | `GET /api/v1/item/{id}/ulasan` | `tests/api/item-id.test.ts` | Mengembalikan daftar kesaksian `Ulasan` milik wilayah ulayat `{id}` | `200` | `200` | **Lulus** |
| **16** | `GET /api/v1/item/{id}/ulasan` | `tests/api/item-id.test.ts` | Item induk tidak ditemukan (`999999`) | `404` (`problem+json`) | `404` | **Lulus** |
| **17–20** | Unit `ambilCuaca()` *(4 skenario)* | `tests/eksternal/cuaca.test.ts` | `vi.stubGlobal("fetch")`: respons valid (`29.4 °C`), status `503` → `null`, format berubah → `null`, `TimeoutError` → `null` | Objek `Cuaca` / `null` | Sesuai | **4/4 Lulus** |
| **21** | `GET /api/v1/cuaca` | `tests/api/cuaca.test.ts` | `vi.mock` mengembalikan suhu valid + header `Cache-Control: no-store` | `200` | `200` | **Lulus** |
| **22** | `GET /api/v1/cuaca` | `tests/api/cuaca.test.ts` | `vi.mock` mengembalikan `null` → Problem Details RFC 9457 | `503` (`problem+json`) | `503` | **Lulus** |

### B. Keluaran `npm run test:run` dan Lint OpenAPI
```text
$ npm run test:run
 RUN  v5.1.2 .../Pengembangan Aplikasi Web

 ✓ tests/api/item.test.ts (7 tests) 175ms
 ✓ tests/api/item-id.test.ts (9 tests) 176ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 18ms
 ✓ tests/api/cuaca.test.ts (2 tests) 15ms

 Test Files  4 passed (4)
      Tests  22 passed (22)
   Duration  894ms

# Pemeriksaan basis data pengembangan sesudah uji selesai:
Dev DB Item count: 6 (utuh, tidak tersentuh oleh pengujian)

$ npx @redocly/cli lint docs/api/openapi.yaml
validating docs/api/openapi.yaml...
docs/api/openapi.yaml: validated in 23ms

Woohoo! Your API description is valid. 🎉
```

* **Tautan Koleksi Uji API (Bruno — padanan koleksi Postman pada Modul 8 & 9):** [docs/api/bruno/](../api/bruno/) (ditambahkan [09-cuaca-200.bru](../api/bruno/09-cuaca-200.bru) untuk `GET /api/v1/cuaca` beserta asersi `200` dan `Cache-Control: no-store`).
* **Spesifikasi & Dokumentasi HTML OpenAPI Terbarui (7 Operasi):** [docs/api/openapi.yaml](../api/openapi.yaml) dan [docs/api/index.html](../api/index.html).

### C. Bukti Uji Mutasi (Pemeriksaan Mutu Uji)
Kode `galatValidasi()` pada `src/lib/api/problem.ts` diubah sementara dari status `422` menjadi `400`, lalu `vitest run` dijalankan:

```text
# 1. Saat kode dirusak sementara (status 422 -> 400):
 FAIL  tests/api/item.test.ts > POST /api/v1/item menolak masukan salah > judul kosong
 FAIL  tests/api/item.test.ts > POST /api/v1/item menolak masukan salah > kategori di luar pilihan
AssertionError: expected 400 to be 422 // Object.is equality

- Expected: 422
+ Received: 400

 Test Files  1 failed (1)
      Tests  2 failed | 5 passed (7)

# 2. Setelah kode dikembalikan ke 422 semula:
 Test Files  4 passed (4)
      Tests  22 passed (22)
```
Kegagalan eksplisit `expected 400 to be 422` membuktikan bahwa uji benar-benar memverifikasi kontrak spesifikasi OpenAPI dan tidak lulus secara semu.

---

## 5. Keputusan Teknis

1. **Pemisahan Data Bersama vs. Data Per Pengguna (*Security-First Caching*):**
   Pada model *Cache Components* Next.js 16, menyimpan data sesi (`ambilSesi()` yang membaca cookie `HttpOnly`) di dalam fungsi `"use cache"` akan membagikan identitas `Tetua Adat` ke pengunjung anonim berikutnya. Oleh karena itu, hanya `daftarItemPublik()` (daftar arsip wilayah ulayat publik yang sama untuk seluruh pengunjung) yang ditandai `"use cache"`, sedangkan sesi pengguna pada `/masuk` & `/katalog/tambah` serta komponen cuaca *real-time* `KartuCuaca` (`await connection()`) dijalankan per permintaan di dalam batas `<Suspense>`.
2. **Pemilihan Profil `cacheLife("hours")`:**
   Arsip wilayah ulayat adat Kabupaten Mimika bukan data berfrekuensi detik, melainkan data referensi publik yang hanya berubah saat terjadi pendaftaran atau pembaruan klaim. Profil `"hours"` (*stale* 5 menit di klien, *revalidate* 1 jam, *expire* 1 hari) menekan beban kueri PostgreSQL secara optimal tanpa mengorbankan keterbaruan karena setiap mutasi langsung memicu pembatalan berbasis tag `"item"`.
3. **Pemilihan `revalidateTag("item", "max")` Dibanding `{ expire: 0 }` atau `updateTag`:**
   * `updateTag("item")` hanya tersedia di dalam *Server Action* sehingga tidak dapat dipanggil dari Route Handler REST API (`/api/v1/item*`).
   * Pada Route Handler, `revalidateTag("item", "max")` menerapkan semantik **`stale-while-revalidate` (RFC 9111)**: sebagaimana terbukti pada pengamatan Bagian 2C, muat ulang pertama setelah `PATCH` langsung menyajikan respons cepat (`11.38.12 WIB`) tanpa menahan koneksi pengunjung sementara server menyegarkan *cache* di latar belakang untuk pengunjung berikutnya (`11.38.57 WIB`). Opsi `{ expire: 0 }` dicadangkan hanya bila penghapusan darurat menuntut data lama hilang seketika dengan konsekuensi permintaan berikutnya harus menunggu kueri database selesai.
4. **Pemilihan Empat Teknik Tiruan pada Vitest (`vi.mock` vs. `vi.stubGlobal`):**
   * **`vi.stubGlobal("fetch", vi.fn(...))`** mengganti API global bawaan runtime (`globalThis.fetch`) pada `tests/eksternal/cuaca.test.ts` (dan otomatis dipulihkan oleh `unstubGlobals: true`) agar pengujian bisa memeriksa logika internal `ambilCuaca()` (penyusunan query URL Open-Meteo, `AbortSignal.timeout(3000)`, pemeriksaan `res.ok`, dan `SkemaCuaca.safeParse`) tanpa menyentuh jaringan internet.
   * **`vi.mock("@/lib/eksternal/cuaca", ...)`** mengganti seluruh modul impor aplikasi pada `tests/api/cuaca.test.ts` agar pengujian Route Handler fokus memverifikasi pemetaan hasil `Cuaca | null` ke status HTTP `200` (`no-store`) atau `503` (`application/problem+json`) tanpa mengulang detail parsing JSON Open-Meteo.
   * **`vi.mock("next/cache", ...)`** menggantikan modul runtime Next.js sekaligus memungkinkan asersi `expect(revalidateTag).toHaveBeenCalledWith("item", "max")` pada mutasi berhasil dan `not.toHaveBeenCalled()` pada mutasi gagal.
   * **`vi.mock("server-only", () => ({}))`** menonaktifkan penjaga impor `server-only` di lingkungan Node.js Vitest agar berkas uji dapat mengimpor `ambilCuaca` dan `prisma`.
   * **Alasan tidak memanggil layanan eksternal asli saat uji otomatis:** Panggilan internet asli membuat hasil uji tidak deterministik (bisa gagal karena jaringan kampus/gangguan Open-Meteo), lambat, tidak bisa mereproduksi galat `503`/`TimeoutError`/perubahan skema secara terkendali, dan berisiko menghabiskan kuota *rate limit* penyedia. Untuk mencegah kebocoran panggilan asli, `.env.test` secara sengaja menetapkan `CUACA_API_URL=https://api.open-meteo.invalid/v1/forecast` (RFC 6761).

---

## 6. Kendala dan Penyelesaian

1. **Konflik `src/middleware.ts` dan `src/proxy.ts` setelah Upgrade ke Next.js `16.4.6`:**
   Saat menjalankan `next build` pertama kali di Next.js 16.4, muncul galat *`Both middleware file "./src/middleware.ts" and proxy file "./src/proxy.ts" are detected`*. Penyebabnya, pada Modul 5 proyek masih berjalan di Next.js 15 sehingga membutuhkan berkas jembatan `middleware.ts`. Setelah ditingkatkan ke Next.js 16.4, `src/middleware.ts` dihapus dan Next.js langsung mengenali `src/proxy.ts` secara bawaan (`ƒ Proxy`).
2. **Prerender `<KartuCuaca />` pada Mode `cacheComponents: true`:**
   Pada percobaan build awal, pemanggilan `fetch` tak ter-cache di dalam `ambilCuaca()` tertangkap blok `catch` saat Next.js melakukan *static prerendering*. Penyelesaiannya adalah memanggil `await connection()` dari `"next/server"` di baris awal Server Component `KartuCuaca.tsx`, sehingga Next.js menandai batas `<Suspense>` tersebut sebagai *server-streamed* saat permintaan tanpa mengotori fungsi murni `ambilCuaca()`.
3. **Kompatibilitas `Request` Standar vs. `NextRequest` di Vitest:**
   Handler `GET /api/v1/item` dari Modul 8 semula membaca `request.nextUrl.searchParams`. Ketika dipanggil langsung dari Vitest memakai `new Request(...)` standar Web API, properti `nextUrl` bernilai `undefined`. Kode diperbarui menjadi `new URL(request.url).searchParams` yang bekerja identik baik di runtime Next.js maupun di Vitest.
4. **Urutan Pembersihan Basis Data Uji (`onDelete: Restrict`):**
   Karena relasi `Ulasan.itemId -> Item.id` menerapkan `onDelete: Restrict`, pemanggilan `prisma.item.deleteMany()` di `beforeEach` akan gagal bila uji sebelumnya menyisipkan data `Ulasan`. Penyelesaiannya adalah selalu menjalankan `await prisma.ulasan.deleteMany()` terlebih dahulu sebelum `await prisma.item.deleteMany()` pada basis data `produk_test`.

---

## 7. Catatan Pemanfaatan AI

* **Alat yang digunakan:** Antigravity AI Coding Assistant (Google DeepMind) pada Antigravity IDE.
* **Perintah utama per bagian:**
  1. **Persiapan:** Meningkatkan proyek `Pengembangan Aplikasi Web/` ke Next.js `16.4.6` & Vitest `5.1.2` di SSD eksternal, memasang `server-only`, `vite-tsconfig-paths`, dan `dotenv-cli`, serta menyiapkan basis data uji `produk_test` dan `.env.test` (diabaikan `.gitignore`).
  2. **Bagian 1 (Layanan Eksternal):** Mengimplementasikan `src/lib/eksternal/cuaca.ts` (Open-Meteo koordinat Kabupaten Mimika dengan `AbortSignal.timeout(3000)`, `res.ok`, validasi Zod `safeParse`, fallback `null`), Route Handler `GET /api/v1/cuaca`, pembaruan `docs/api/openapi.yaml`, serta verifikasi `curl -i` (`200` dan `503`).
  3. **Bagian 2 (Cache Components & Revalidasi):** Mengaktifkan `cacheComponents: true` & `partialPrefetching: true` di `next.config.ts`, membuat `daftarItemPublik()` (`"use cache"`, `cacheLife("hours")`, `cacheTag("item")`), menampilkan stempel `"Data diambil pukul ... WIB"` di `/katalog`, dan menambahkan `revalidateTag("item", "max")` pada Route Handler `POST`/`PATCH`/`DELETE`.
  4. **Bagian 3 (Kondisi Antarmuka):** Memasang `KartuCuaca` di dalam `<Suspense>` sendiri, menyempurnakan `loading.tsx` (`aria-busy="true"`, `sr-only`) dan `error.tsx` (`useEffect` logging `error.digest`, pesan ramah pengguna, tombol `Coba lagi`), serta menguji ketiga kondisi UI.
  5. **Bagian 4 & 5 (Pengujian Vitest & Uji Mutasi):** Menyusun `vitest.config.mts` dan 4 berkas uji (22 pengujian mencakup seluruh 7 operasi API dan 4 skenario tiruan Open-Meteo), menjalankan uji mutasi `422 -> 400`, serta menyusun dan mengaudit `docs/praktikum/modul-09.md` terhadap panduan Modul 9.
* **Bagian yang digunakan dan disesuaikan:**
  * Koordinat cuaca disesuaikan ke Kabupaten Mimika (`-4.55, 136.89`, zona waktu `Asia/Jayapura`), `daftarItemPublik()` menyertakan relasi `ulasan` agar kartu katalog tetap menampilkan jumlah kesaksian saksi adat, `loading.tsx` dan `error.tsx` memakai elemen `<div>` agar tidak menumpuk `<main>` di dalam `RootLayout`, `.env.example` dibersihkan dari nilai kredensial demo, serta pengujian diperluas dari contoh modul menjadi **22 kasus uji** yang mencakup pula `GET /api/v1/item/{id}/ulasan` dan konflik `409` (`P2002` & relasi `Ulasan`).
* **Cara memverifikasi secara mandiri:**
  1. Menjalankan `npm run test:run` (`4 passed` berkas uji, `22 passed` skenario uji dalam `894ms`) dan memastikan jumlah data di DB pengembangan tetap utuh (`6` item seed).
  2. Merusak sementara status `422` menjadi `400` di `src/lib/api/problem.ts` dan memverifikasi Vitest gagal dengan `AssertionError: expected 400 to be 422`, lalu mengembalikannya.
  3. Menjalankan `npx tsc --noEmit` (`0` galat), `npm run lint` (`0` galat/peringatan), `npx @redocly/cli lint docs/api/openapi.yaml` (`valid`, `0` galat/peringatan), dan `npm run build` (`14/14` halaman berhasil dibangun dengan `/katalog` berstatus `Partial Prerender`).
  4. Mengamati langsung `curl -i /api/v1/cuaca` (`200` dan `503`), perubahan waktu `"Data diambil pukul ... WIB"` sebelum dan sesudah `PATCH`, serta memeriksa tangkapan layar ketiga kondisi antarmuka.
