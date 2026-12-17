# Rencana Keberlangsungan Bisnis (*Business Continuity Plan / BCP*) — TanahKita (`sec-0.3`)

* **Produk:** TanahKita — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua (Kabupaten Mimika)
* **Mahasiswa:** Yosafat Jacobus (`105224016`)
* **Mata Kuliah:** Keamanan Komputasi dan Siber (`CS5-2026`) — Tugas 3 (`sec-0.3`)

---

## 1. Tujuan & Batas Pemulihan Layanan (RTO & RPO)

Karena **TanahKita** mendukung dokumentasi batas tanah ulayat saat mediasi adat di lapangan, ketersediaan data yang utuh saat sengketa berlangsung menjadi prioritas utama (`RSK-04`), namun **tidak boleh mengorbankan integritas hukum** (`RSK-01`):

| Tier Layanan | Komponen | **RTO (*Recovery Time Objective*)** | **RPO (*Recovery Point Objective*)** | Alasan Penetapan Target |
| :---: | :--- | :---: | :---: | :--- |
| **Tier 1 (Kritis)** | **Basis Data PostgreSQL 18 (`produk`) & Kunci Verifikasi** | **$\le 30\text{ menit}$** | **$\le 24\text{ jam}$** *(cadangan harian)* / **$\le 15\text{ menit}$** *(bila WAL aktif)* | Mediasi adat di Mimika berlangsung harian/sesi terjadwal; kehilangan data melebihi 1 hari kerja atau pemadaman >30 menit menghambat sidang mediasi. Uji `pg_restore` nyata memakan waktu `0.414 detik`. |
| **Tier 1 (Kritis)** | **Layanan Web Next.js + Proxy TLS Caddy (`sec-0.3`)** | **$\le 30\text{ menit}$** | `0` *(stateless container)* | Aplikasi dapat dibangun/dijalankan ulang cepat dari image bertanda digest di `compose.yaml` + Caddyfile. |
| **Tier 2 (Penting)** | **Modul Kriptografi & Verifikasi Amplop (`Kriptografi/`)** | **$\le 15\text{ menit}$** *(dapat berjalan luring)* | `0` *(amplop tersimpan portabel)* | Verifikasi tanda tangan `Ed25519` dan dekripsi `X25519` tetap berjalan di laptop/server cadangan **secara luring tanpa internet/DB pusat**. |
| **Tier 3 (Pendukung)** | **Integrasi Cuaca Eksternal Open-Meteo (`/api/v1/cuaca`)** | *Best-effort* (degradasi anggun) | Tidak berlaku (*data real-time*) | Aplikasi sudah menerapkan *timeout* + *fallback* UI sehingga kegagalan Open-Meteo tidak melumpuhkan katalog ulayat. |

---

## 2. Mode Operasi Terdegradasi (*Degraded / Offline Mode*)

Apabila server web pusat atau koneksi internet desa Mimika terputus total:
1. **Layanan Baca Publik & Verifikasi Amplop Tetap Jalan Luring:** Verifikator BPN/Adat tetap dapat memverifikasi keabsahan tanda tangan `Ed25519` dan sidik jari `SHA-256` dokumen berita acara menggunakan modul Python `Kriptografi/src/hybrid_envelope.py` di perangkat lokal dengan mengacu pada `TrustedKeyRegistry` tersemat (*fingerprint pinning*).
2. **Pencatatan Antrean Sementara:** Pendaftaran baru dicatat sementara dalam berkas JSON kanonis bertanda tangan dan ditandatangani ulang setelah server utama pulih agar urutan `LandRecordChain` tetap konsisten.

---

## 3. Rantai Eskalasi & Aktivasi BCP

| Urutan | Peran | Saluran Kontak (Sintetis) | Kriteria Aktivasi |
| :---: | :--- | :--- | :--- |
| **1** | **Incident Commander (Pengelola Sistem)** | `ops-ic@tanahkita.contoh.test` | Gangguan sistem > 10 menit, indikasi perusakan DB, atau alert `CRITICAL` terkonfirmasi. |
| **2** | **Database & Infra Custodian** | `dba-infra@tanahkita.contoh.test` | Dibutuhkan eksekusi `backup-restore-test.sh` / `pg_restore` ke instans pemulihan. |
| **3** | **Otoritas Adat & Kunci Publik (`Tetua Adat`)** | Verifikasi tatap muka / saluran tepercaya | Terindikasi kunci privat `Ed25519`/`X25519` bocor dan perlu aktivasi `handle_key_compromise()`. |

---

## 4. Uji Berkala BCP
* **Frekuensi Uji Restore Teknis:** Minimal **1x setiap akhir rilis milestone** (`security/scripts/backup-restore-test.sh`) untuk memastikan dump PostgreSQL selalu dapat dipulihkan dan cocok jumlah barisnya.
* **Frekuensi Gladi Tabletop:** Minimal **1x per semester** bersama tim kecil (hasil gladi terdokumentasi pada [`tabletop-report.md`](tabletop-report.md)).
