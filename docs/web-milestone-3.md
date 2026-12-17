# Laporan Milestone 3 (`v0.3`) — Pengembangan Aplikasi Web (PAW)
## Aplikasi Web Berotentikasi, RESTful API RFC 9457, Layanan Eksternal, & Pengamanan OWASP Top 10:2025

* **Nama Mahasiswa:** Yosafat Jacobus (`105224016`)
* **Produk Terintegrasi:** **TanahKita** — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua (Kabupaten Mimika)
* **Repositori:** [https://github.com/yosafatjac/tanahkita](https://github.com/yosafatjac/tanahkita)
* **Penanda Rilis:** `v0.3`
* **Tumpukan Teknologi:** Next.js `16.4.6` (App Router, Turbopack, Cache Components), React `19`, TypeScript `5`, Better Auth `1.7.30`, Prisma ORM `7.10.1`, PostgreSQL `18`, Zod `4.6.7`, Vitest `5.1.2`

---

## 1. Keterlacakan Deliverable Bagian A (50 Poin)

| Kriteria | Implementasi pada TanahKita `v0.3` | Berkas & Bukti Terkait |
| :--- | :--- | :--- |
| **A1. Kelanjutan Web & Min. 5 Endpoint REST (RFC 9457)** | Seluruh fitur `v0.1` & `v0.2` tetap berjalan utuh; menyediakan **8 operasi endpoint REST** (`GET/POST /api/v1/item`, `GET/PATCH/DELETE /api/v1/item/{id}`, `GET /api/v1/item/{id}/ulasan`, `GET /api/v1/cuaca`, `GET /api/v1/pengguna`, plus rute Better Auth `/api/auth/[...all]`). Seluruh galat memakai helper `problem()` (`application/problem+json` RFC 9457). | [src/lib/api/problem.ts](../Pengembangan%20Aplikasi%20Web/src/lib/api/problem.ts), [src/app/api/v1/](../Pengembangan%20Aplikasi%20Web/src/app/api/v1/) |
| **A2. Layanan Eksternal + Kondisi Antarmuka Lengkap** | Integrasi **Open-Meteo Weather API** untuk kondisi cuaca Kabupaten Mimika (`-4.55, 136.89`) melalui [src/lib/eksternal/cuaca.ts](../Pengembangan%20Aplikasi%20Web/src/lib/eksternal/cuaca.ts) dengan `AbortSignal.timeout`, validasi respons Zod, pemetaan DTO ringkas, *fallback* aman saat layanan gagal, dan *Caching* (`"use cache"` + `cacheLife("hours")` + `cacheTag("item")`). Antarmuka `KartuCuaca` dibungkus `<Suspense>` dengan kondisi *loading*, *normal*, dan *partial/fallback*. | [src/lib/eksternal/cuaca.ts](../Pengembangan%20Aplikasi%20Web/src/lib/eksternal/cuaca.ts), [src/components/KartuCuaca.tsx](../Pengembangan%20Aplikasi%20Web/src/components/KartuCuaca.tsx), [docs/praktikum/modul-09.md](praktikum/modul-09.md) |
| **A3. Spesifikasi OpenAPI 3.1 Valid & Sinkron** | Spesifikasi lengkap `openapi: 3.1.0` mencakup seluruh path `/api/v1/*`, parameter paginasi/kategori/`?q=`, skema JSON, kode respons `200`/`201`/`204`/`400`/`401`/`403`/`404`/`409`/`422`/`503`, dan komponen `ProblemDetails`. Divalidasi dengan `@redocly/cli lint` (`valid in 13ms`, `0` galat). | [docs/api/openapi.yaml](api/openapi.yaml), [redocly.yaml](../Pengembangan%20Aplikasi%20Web/redocly.yaml) |
| **A4. Uji Otomatis API & Layanan Eksternal** | **49 skenario Vitest** pada **7 berkas uji** (mencakup uji normal & galat `/api/v1/item`, `/api/v1/item/{id}`, `/api/v1/item/{id}/ulasan`, `/api/v1/cuaca`, `/api/v1/pengguna`, `ambilCuaca` dengan `fetch` tiruan, Server Actions, dan keamanan) seluruhnya **LULUS (`49 passed`)**. | [tests/](../Pengembangan%20Aplikasi%20Web/tests/) |

---

## 2. Keterlacakan Deliverable Bagian B (50 Poin)

| Kriteria | Implementasi pada TanahKita `v0.3` | Berkas & Bukti Terkait |
| :--- | :--- | :--- |
| **B1. Autentikasi, RBAC, & Kepemilikan Objek** | Better Auth `1.7.30` (`scrypt` + sesi basis data `session` di PostgreSQL 18), 3 peran (`PENGGUNA`, `VERIFIKATOR`, `ADMIN` dengan `role` terkunci `input: false`), matriks RBAC terpusat di [otorisasi.ts](../Pengembangan%20Aplikasi%20Web/src/lib/otorisasi.ts), DAL [dal.ts](../Pengembangan%20Aplikasi%20Web/src/lib/dal.ts), `proxy.ts` optimistik, serta filter kepemilikan `cakupanItem(p)` (*anti-IDOR* `404`). | [src/lib/auth.ts](../Pengembangan%20Aplikasi%20Web/src/lib/auth.ts), [src/lib/dal.ts](../Pengembangan%20Aplikasi%20Web/src/lib/dal.ts), [docs/praktikum/modul-10.md](praktikum/modul-10.md) |
| **B2. Pemetaan 6 Risiko OWASP Top 10:2025** | Identifikasi ancaman spesifik, mitigasi implementatif, bukti verifikasi, keterbatasan saat ini, dan risiko tersisa untuk kategori **`A01`**, **`A02`**, **`A03`**, **`A05`**, **`A07`**, dan **`A09`** terdokumentasi lengkap. | [docs/keamanan.md](keamanan.md#4-analisis-enam-kategori-risiko-owasp-top-102025-pada-tanahkita) |
| **B3. Kontrol Keamanan & Uji Keamanan Terstruktur** | 1) Validasi `.strict()` anti-*mass-assignment* dan pencarian aman `?q=` terparameterisasi Prisma (`A05`).<br>2) Header keamanan HTTP & `poweredByHeader: false` pada `next.config.ts` (`A02`).<br>3) Logging keamanan JSON terstruktur dengan redaksi rahasia `src/lib/log-keamanan.ts` (`A09`).<br>4) Laporan pengujian keamanan lengkap (`401`/`403`/`404`/`422`/`SQLi`/`XSS`/header/log) seluruhnya lulus. | [next.config.ts](../Pengembangan%20Aplikasi%20Web/next.config.ts), [src/lib/log-keamanan.ts](../Pengembangan%20Aplikasi%20Web/src/lib/log-keamanan.ts), [tests/api/keamanan.test.ts](../Pengembangan%20Aplikasi%20Web/tests/api/keamanan.test.ts), [docs/keamanan.md](keamanan.md#5-ringkasan-laporan-pengujian-keamanan-terpadu-v03) |
| **B4. Dokumentasi, Konfigurasi Aman, & Kebersihan Repo** | Root [README.md](../README.md) dan [Pengembangan Aplikasi Web/README.md](../Pengembangan%20Aplikasi%20Web/README.md) diperbarui dengan fitur `v0.3`, arsitektur API, integrasi eksternal, dan perintah uji; `.env.example` hanya berisi placeholder; `.env*` dan `.lab/` diabaikan di `.gitignore`; `AI_LOG.md` diperbarui. | [README.md](../README.md), [Pengembangan Aplikasi Web/.env.example](../Pengembangan%20Aplikasi%20Web/.env.example), [AI_LOG.md](../AI_LOG.md) |
