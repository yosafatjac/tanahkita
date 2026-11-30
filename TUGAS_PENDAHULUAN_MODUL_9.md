# Tugas Pendahuluan Modul 9 — Konsumsi Layanan dan Pengujian API

* **Nama:** Yosafat Jacobus  
* **NIM:** 105224016  
* **Program Studi:** Ilmu Komputer, Universitas Pertamina  
* **Mata Kuliah:** Praktikum Pengembangan Aplikasi Web (`052356`) — Modul 9 (Pekan 10)  
* **Produk:** **TanahKita** (Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua — Kabupaten Mimika)  
* **Repositori:** [https://github.com/yosafatjac/tanahkita](https://github.com/yosafatjac/tanahkita)  

---

## 1. Tabel Rencana Uji Otomatis dari `docs/api/openapi.yaml` (Modul 8)

Berdasarkan spesifikasi **OpenAPI 3.1.0** produk **TanahKita** pada `docs/api/openapi.yaml`, berikut adalah rencana pengujian otomatis (Vitest) untuk seluruh **6 endpoint** di bawah `/api/v1` (melampaui batas minimal 5 endpoint), lengkap dengan skenario berhasil, skenario galat, dan kode status yang diharapkan sesuai kontrak spesifikasi:

| No | Metode | Path | Skenario Berhasil | Status Harapan (Berhasil) | Skenario Galat | Status Harapan (Galat) |
| :---: | :---: | :--- | :--- | :---: | :--- | :---: |
| **1** | `GET` | `/api/v1/item` | Meminta daftar wilayah ulayat terpaginasi (`?halaman=1&batas=2` atau `?kategori=HutanAdat`) pada basis data uji yang telah diisi data sintetis. | **`200 OK`** (`data` berupa array `Item` + `meta: { halaman, batas, total }`) | Mengirim parameter kueri melebihi batas spesifikasi (`?batas=500`, maks. `50`) atau nilai `kategori` di luar enum. | **`400 Bad Request`** (`application/problem+json`) |
| **2** | `POST` | `/api/v1/item` | Mengirim JSON wilayah ulayat valid (`judul`, `kategori: "ZonaSagu"`, `distrik`, `luasHektar`, `deskripsi`, `tersedia: true`) untuk membuat arsip baru. | **`201 Created`** + header `Location: /api/v1/item/{id}` + `revalidateTag("item", "max")` terpanggil | Mengirim JSON valid dengan `judul: ""` (< 3 karakter) atau `kategori: "transportasi"` di luar enum (juga diuji: JSON rusak `"{rusak"` → `400`; judul duplikat → `409`). | **`422 Unprocessable Content`** (`application/problem+json` dengan objek `errors`; `revalidateTag` tidak dipanggil) |
| **3** | `GET` | `/api/v1/item/{id}` | Meminta detail satu wilayah ulayat dengan `id` bilangan bulat positif yang ada di basis data uji. | **`200 OK`** (objek `Item` sesuai skema) | Meminta detail dengan `id` yang tidak ada (`GET /api/v1/item/999999`) — serta uji `id` bukan angka (`abc` → `400`). | **`404 Not Found`** (`application/problem+json`) |
| **4** | `PATCH` | `/api/v1/item/{id}` | Mengirim pembaruan parsial valid (`{"tersedia": false}` atau pembaruan `deskripsi`) pada `id` yang ada di basis data uji. | **`200 OK`** (objek `Item` terbarui + `revalidateTag("item", "max")` terpanggil) | Mengirim body kosong `{}` (melanggar `minProperties: 1`) atau `{"judul": ""}` (juga diuji: `id` tidak ada → `404`; judul duplikat → `409`). | **`422 Unprocessable Content`** (`application/problem+json`) |
| **5** | `DELETE` | `/api/v1/item/{id}` | Menghapus satu wilayah ulayat uji yang **tidak memiliki** baris anak pada tabel `Ulasan`, lalu memastikan `GET` ulang mengembalikan `404`. | **`204 No Content`** (tanpa body + `revalidateTag("item", "max")` terpanggil) | Menghapus wilayah ulayat yang masih memiliki minimal satu baris `Ulasan` (`onDelete: Restrict`) — serta `DELETE` ulang pada `id` yang sudah terhapus (`404`). | **`409 Conflict`** (`application/problem+json`) |
| **6** | `GET` | `/api/v1/item/{id}/ulasan` | Meminta daftar kesaksian saksi batas adat (`Ulasan`) milik wilayah ulayat `id` yang ada di basis data uji. | **`200 OK`** (`{ data: Ulasan[] }` terurut terbaru) | Meminta daftar ulasan untuk `id` wilayah ulayat yang tidak ditemukan (`GET /api/v1/item/999999/ulasan`) — serta `id` tidak sah (`abc` → `400`). | **`404 Not Found`** (`application/problem+json`) |

*(Catatan: Setiap nilai status harapan, format header `Location`, dan tipe konten `application/problem+json` di atas diturunkan langsung dari kontrak `docs/api/openapi.yaml`, bukan disalin dari keluaran implementasi.)*

---

## 2. Pemilihan Layanan Eksternal Gratis yang Relevan dengan Produk TanahKita

* **Nama Layanan:** **Open-Meteo Weather Forecast API (v1)**
* **Relevansi dengan Produk TanahKita:** **TanahKita** mengelola arsip wilayah ulayat adat Papua di **Kabupaten Mimika (Timika, Papua Tengah)** seperti *Hutan Adat*, *Zona Sagu*, *Pesisir Ulayat*, dan *Perkebunan Komunal*. Menampilkan suhu dan kondisi cuaca lapangan terkini pada wilayah Kabupaten Mimika (`latitude=-4.55`, `longitude=136.89`, zona waktu `Asia/Jayapura`) di halaman katalog membantu Tetua Adat dan Verifikator Adat merencanakan survei patok batas lapangan serta memantau kondisi lingkungan kawasan ulayat secara ringkas.
* **URL Dokumentasi:** [https://open-meteo.com/en/docs](https://open-meteo.com/en/docs) (endpoint dasar: `https://api.open-meteo.com/v1/forecast`)
* **Data yang Diambil:**
  * Suhu udara permukaan 2 meter terkini (`current.temperature_2m`, dipetakan ke properti `suhuC` dalam satuan `°C`), dan
  * Stempel waktu pengukuran terkini (`current.time`, dipetakan ke properti `waktu`).
* **Perlu atau Tidaknya Kunci API:** **Tidak memerlukan kunci API** untuk penggunaan nonkomersial/akademik (akses terbuka tanpa registrasi). Meski demikian, modul pemanggil tetap memakai `import "server-only"` dan membaca konfigurasi dari `process.env` di server agar pola arsitekturnya aman dan siap bila suatu saat berpindah ke layanan berkunci.
* **Batas Pemakaian (*Rate Limit* & Ketentuan):** Gratis untuk penggunaan **nonkomersial di bawah 10.000 panggilan API per hari** (dengan batas wajar < 5.000 panggilan/jam dan < 600 panggilan/menit, tanpa pemakaian komersial). Aplikasi membatasi panggilan hanya saat diperlukan dan melarang panggilan ke layanan asli pada pengujian otomatis.
* **Nama *Environment Variable* yang Dipakai:**
  * `CUACA_API_URL` *(tanpa awalan `NEXT_PUBLIC_`, hanya tersedia di server)* — diisi `https://api.open-meteo.com/v1/forecast` pada `.env.local` (tidak di-commit), diarahkan ke `https://api.open-meteo.invalid/v1/forecast` pada `.env.test` (tidak di-commit) untuk mencegah kebocoran panggilan jaringan saat pengujian, dan dicantumkan tanpa nilai rahasia pada `.env.example` (di-commit).
  * `CUACA_API_KEY` *(opsional, disiapkan kosong pada `.env.example` sebagai standar bila suatu saat beralih ke penyedia layanan yang memerlukan kunci API)*.

---

## 3. Pengelompokan Data Produk TanahKita: Data Bersama vs. Data Per Pengguna & Strategi *Cache*

Prinsip keamanan *caching* pada **Next.js 16 (*Cache Components*)** menegaskan bahwa **hanya data bersama yang identik bagi semua pengunjung yang boleh masuk *cache* bersama**, sedangkan data milik satu pengguna wajib dibaca saat permintaan di dalam `<Suspense>` agar tidak terjadi kebocoran data lintas pengguna (*cross-user data leak*).

### A. Data Bersama (*Shared Public Data* — Boleh Di-*Cache* dengan `"use cache"`)

| No | Data Produk **TanahKita** | Lokasi / Fungsi | Usulan Profil `cacheLife` | Nama `cacheTag` | Alasan Pemilihan Profil & Tag |
| :---: | :--- | :--- | :---: | :---: | :--- |
| **1** | **Daftar katalog wilayah ulayat publik** (seluruh baris tabel `Item`) | `lib/layanan/item.ts` (`daftarItemPublik()`) pada `/katalog` | **`"hours"`** *(stale 5 menit, revalidate 1 jam, expire 1 hari)* | **`"item"`** | Data identik untuk seluruh pengunjung publik dan jarang berubah (hanya berubah saat ada pendaftaran, sunting, atau hapus wilayah ulayat). Profil `"hours"` mengurangi beban kueri PostgreSQL secara signifikan, sementara tag `"item"` langsung ditandai basi lewat `revalidateTag("item", "max")` setelah mutasi `POST`/`PATCH`/`DELETE` di Route Handler (atau `updateTag("item")` di Server Action). |
| **2** | **Detail satu arsip wilayah ulayat publik** (judul, kategori, distrik, luas hektar, deskripsi patok) | `detailItemPublik(id)` pada `/katalog/[id]` | **`"hours"`** | **`"item"`** dan **`"item-${id}"`** | Informasi patok batas dan atribut dasar wilayah ulayat bersifat publik dan stabil. Kombinasi tag koleksi `"item"` dan tag spesifik `"item-${id}"` memungkinkan pembatalan yang presisi ketika hanya satu arsip tertentu diubah atau dihapus. |
| **3** | **Daftar kesaksian saksi batas adat publik per wilayah** (tabel `Ulasan` per `itemId`) | `daftarUlasanPublik(itemId)` pada `/katalog/[id]` | **`"minutes"`** *(stale 5 menit, revalidate 1 menit, expire 1 jam)* | **`"ulasan-${itemId}"`** | Kesaksian publik dapat dilihat semua pengunjung, namun frekuensi penambahan/penyuntingannya lebih tinggi dibanding master wilayah ulayat sehingga profil `"minutes"` menjaga data lebih segar dan tag per wilayah (`"ulasan-${itemId}"`) mencegah pembatalan cache wilayah lain yang tidak berubah. |
| **4** | **Statistik ringkasan katalog publik** (jumlah wilayah ulayat, total hektar, sebaran kategori) | Ringkasan agregat pada beranda `/` | **`"hours"`** | **`"item"`** | Data agregat sama untuk semua pengunjung; penggunaan tag `"item"` membuat angka statistik otomatis ikut direvalidasi bersamaan setiap kali daftar `Item` bermutasi. |

### B. Data Per Pengguna & Data Dinamis *Real-Time* (TIDAK Masuk *Cache* Bersama)

| No | Data Produk **TanahKita** | Alasan Tidak Boleh Di-*Cache* Bersama & Cara Penanganannya |
| :---: | :--- | :--- |
| **1** | **Sesi autentikasi & identitas pengguna aktif** (`ambilSesi()` dari cookie `HttpOnly` `sesi` / `tanahkita_sesi_tetua`: `email`, `nama`, `peran`, `marga`, `kedaluwarsa`) | Bersifat privat dan unik bagi tiap pengguna. Menyimpannya di *cache* bersama berisiko membocorkan identitas atau peran (`Tetua Adat`, `Verifikator Adat`, `Pemohon Adat`) ke pengunjung lain. Wajib dibaca per permintaan di dalam `<Suspense>`. |
| **2** | **Status hak akses & kontrol aksi personal (RBAC/ABAC)** (tombol sunting/hapus ulasan milik `Pemohon Adat` sendiri atau aksi manajemen `Tetua Adat`) | Bergantung langsung pada sesi pengguna yang sedang login; harus dievaluasi pada saat permintaan agar otorisasi tidak tertukar antar-pengguna. |
| **3** | **Hasil verifikasi hash dokumen & unggahan berkas pribadi (`/verifikasi`) serta arsip sensitif terenkripsi (`AES-256-GCM`)** | Berisi input spesifik per pengguna dan dokumen sensitif yang tidak boleh disimpan atau dibagi melalui *cache* publik. |
| **4** | **Data suhu cuaca terkini Kabupaten Mimika (`ambilCuaca()` / `KartuCuaca` / `GET /api/v1/cuaca`)** | Bersifat *real-time* (cepat usang) dan bergantung pada layanan eksternal. Dibaca per permintaan di dalam batas `<Suspense>` terpisah (serta `Cache-Control: no-store` pada endpoint API) agar halaman katalog cepat tampil (*streaming*) dan kegagalan sementara (`null`) tidak ikut tersimpan di *cache* bersama. |

---

## 4. Empat Jenis Kegagalan Layanan Eksternal dan Tanggapan Aplikasi TanahKita

Pada **TanahKita**, pemanggilan Open-Meteo diisolasi dalam modul server `lib/eksternal/cuaca.ts` (`import "server-only"`). Fungsi `ambilCuaca()` **tidak pernah melempar galat tak tertangani ke pemanggil**, melainkan mencatat galat di log server dan mengembalikan `null` sehingga pemanggil dapat menerapkan penanganan yang seragam:

| No | Jenis Kegagalan | Gejala Teknis di Kode | Tanggapan di Modul Server (`ambilCuaca`) | Tanggapan di API (`GET /api/v1/cuaca`) & Antarmuka (`/katalog`) |
| :---: | :--- | :--- | :--- | :--- |
| **1** | ***Timeout*** (layanan tidak menjawab melebihi batas waktu) | `fetch(url, { signal: AbortSignal.timeout(3000) })` membatalkan permintaan otomatis setelah **3 detik** dan menolak (*reject*) Promise dengan `DOMException` bernama **`TimeoutError`**. | Ditangkap blok `catch (e)`, nama galat dicatat di log server (`console.error("cuaca: gagal", (e as Error).name)`), lalu mengembalikan **`null`** agar permintaan tidak menggantung tanpa batas. | • **API:** Mengembalikan **`503 Service Unavailable`** dengan format **Problem Details (RFC 9457)** (`Content-Type: application/problem+json`).<br>• **UI:** `KartuCuaca` menampilkan **kondisi sebagian** (`<p role="status">`) berisi pesan ramah bahwa data suhu belum tersedia, sementara daftar katalog wilayah ulayat tetap dapat digunakan. |
| **2** | **Status `5xx`** (atau `429` — kegagalan di sisi server penyedia) | Fungsi `fetch()` **tidak melempar galat** untuk kode status HTTP `4xx`/`5xx`, melainkan mengembalikan objek `Response` dengan properti **`res.ok === false`** (misal `500`, `502`, `503`, `504`). | Memeriksa `if (!res.ok)` secara eksplisit sebelum memanggil `res.json()`, mencatat kode status (`console.error("cuaca: status", res.status)`), lalu langsung mengembalikan **`null`**. | • **API:** Mengembalikan **`503 Service Unavailable`** (`application/problem+json`) tanpa membocorkan respons mentah penyedia eksternal.<br>• **UI:** Menampilkan pesan kondisi sebagian (`role="status"`) pada kartu cuaca tanpa menjatuhkan halaman `/katalog`. |
| **3** | **Format respons berubah** (*schema drift* / kontrak JSON penyedia berubah) | Server penyedia membalas `200 OK`, tetapi struktur/tipe JSON berubah (misalnya field `temperature_2m` hilang atau berubah menjadi string), sehingga validasi **`SkemaCuaca.safeParse(await res.json())` gagal (`!hasil.success`)** (atau `res.json()` gagal parse bila respons bukan JSON). | **Tidak pernah menggunakan data mentah**; kegagalan dicatat (`console.error("cuaca: format respons berubah")`), lalu mengembalikan **`null`** agar tidak memicu *runtime crash* di komponen atau API. | • **API:** Mengembalikan **`503 Service Unavailable`** (`application/problem+json`).<br>• **UI:** Menampilkan pesan kondisi sebagian (`role="status"`) sehingga halaman tetap utuh dan aman. |
| **4** | **Jaringan putus / kegagalan DNS** (*network failure*) | Server kehilangan koneksi internet, *host* tidak dapat dijangkau, atau domain tidak dapat di-*resolve* (seperti domain `.invalid` RFC 6761), sehingga `fetch()` ditolak (*reject*) dengan **`TypeError`**. | Ditangkap blok `catch (e)`, dicatat di log server (`console.error("cuaca: gagal", (e as Error).name)`), lalu mengembalikan **`null`**. | • **API:** Mengembalikan **`503 Service Unavailable`** (`application/problem+json`) dengan pesan generik yang aman.<br>• **UI:** Menampilkan pesan kondisi sebagian (`role="status"`), sementara fitur inti katalog tetap berfungsi normal. |

---

## 5. Perbedaan `vi.mock` dan `vi.stubGlobal` serta Alasan Uji Otomatis Tidak Boleh Memanggil Layanan Eksternal Asli

### A. Perbedaan `vi.mock` dan `vi.stubGlobal` pada Vitest

| Aspek Perbedaan | `vi.mock(modulePath, factory)` | `vi.stubGlobal(name, value)` |
| :--- | :--- | :--- |
| **Target yang Diganti** | Mengganti **modul/paket impor** pada sistem modul Vitest (misalnya modul internal `@/lib/eksternal/cuaca`, modul framework `next/cache`, atau paket `server-only`). | Mengganti **properti/API pada objek global (`globalThis`)** seperti fungsi bawaan `fetch`, `Date`, atau variabel lingkungan global. |
| **Mekanisme *Hoisting* & Cakupan** | **Di-*hoist* otomatis** oleh Vitest ke baris paling atas berkas sebelum semua pernyataan `import`, sehingga modul tiruan sudah aktif sejak modul target diimpor (*level berkas uji*). | **Tidak di-*hoist***; dieksekusi pada saat *runtime* di dalam tiap blok `it(...)` atau `beforeEach(...)` sehingga skenario tiruan dapat diubah-ubah per kasus uji, dan dipulihkan otomatis sebelum uji berikutnya dengan opsi `unstubGlobals: true`. |
| **Contoh Penggunaan di Modul 9** | • `vi.mock("@/lib/eksternal/cuaca", () => ({ ambilCuaca: vi.fn() }))` saat menguji Route Handler `GET /api/v1/cuaca` (kasus `200` & `503`).<br>• `vi.mock("next/cache", ...)` agar `revalidateTag` dapat diverifikasi di luar *runtime* Next.js.<br>• `vi.mock("server-only", () => ({}))` agar modul server tidak melempar galat saat diimpor di Vitest. | • `vi.stubGlobal("fetch", vi.fn(...))` saat menguji fungsi `ambilCuaca()` di `tests/eksternal/cuaca.test.ts` untuk menyimulasikan 4 skenario tanpa jaringan (respons valid `200`, status `503`, format JSON rusak, dan `TimeoutError`). |

### B. Alasan Uji Otomatis Tidak Boleh Memanggil Layanan Eksternal yang Asli

1. **Hasil uji menjadi tidak deterministik (*flaky tests*):** Uji bisa tiba-tiba gagal meskipun kode benar hanya karena koneksi internet putus, gangguan sementara server pihak ketiga, atau nilai data dinamis (seperti suhu cuaca) yang selalu berubah.
2. **Skenario kegagalan sulit atau mustahil direproduksi secara konsisten:** Uji otomatis harus memverifikasi respons `503`, *timeout* > 3 detik (`TimeoutError`), dan perubahan format JSON; layanan asli tidak dapat diperintah untuk sengaja rusak saat pengujian berjalan.
3. **Memperlambat eksekusi uji (*slow feedback loop*):** Panggilan jaringan nyata memakan waktu ratusan milidetik hingga beberapa detik per kasus uji, sehingga memperlambat pengembangan lokal maupun *CI/CD*.
4. **Risiko menghabiskan kuota, terkena *rate limit* (`429`), atau menimbulkan biaya:** Menjalankan uji otomatis berulang kali ke API asli dapat melanggar ketentuan batas pemakaian harian penyedia layanan (seperti batas Open-Meteo) atau memicu biaya pada layanan berbayar.
5. **Isolasi lingkungan uji dan keamanan rahasia:** Uji tidak seharusnya bergantung pada kunci API produksi maupun konektivitas internet; mengarahkan `CUACA_API_URL` pada `.env.test` ke domain `.invalid` (RFC 6761) memastikan uji yang lupa melakukan *mock*/*stub* langsung gagal secara terang-terangan (*fail-fast*) alih-alih diam-diam memanggil layanan asli.

---

### Catatan Pemanfaatan AI
* **Alat:** Antigravity AI Coding Assistant (Google DeepMind) pada Antigravity IDE.
* **Tujuan & Perintah Utama:** Membantu menyusun kerangka jawaban 5 soal Tugas Pendahuluan Modul 9 berdasarkan spesifikasi aktual `docs/api/openapi.yaml`, skema `prisma/schema.prisma`, `src/lib/sesi.ts`, serta materi `Modul 9 Praktikum PAW 2026.pdf`.
* **Bagian yang Disesuaikan & Diverifikasi Mandiri:** Seluruh daftar endpoint (`6` operasi `/api/v1/item*`), koordinat wilayah Kabupaten Mimika, pembagian data bersama vs. data per pengguna (`Item`, `Ulasan`, cookie sesi `HttpOnly`), empat skenario kegagalan layanan eksternal, serta perbandingan `vi.mock` vs. `vi.stubGlobal` telah diperiksa dan dicocokkan langsung terhadap berkas `docs/api/openapi.yaml` dan `Modul 9 Praktikum PAW 2026.pdf` (Bagian B, D, E, dan F).
