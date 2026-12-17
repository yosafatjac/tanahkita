# Playbook Tanggap Insiden IR-02: Manipulasi Data, Probing SQLi (`DET-003`), & Pemulihan Bencana Database

* **Produk:** TanahKita (`sec-0.3`)
* **Pemicu Deteksi:** Alert `DET-003` (`CRITICAL` SQLi/XSS probing berlanjut dengan kejanggalan data), kegagalan verifikasi `AuthenticatedLandRecordChain` (`HMAC-SHA-256`) / `Ed25519`, atau kegagalan/enkripsi ilegal pada layanan PostgreSQL 18 (`RSK-01` & `RSK-04`).
* **Target Pemulihan:** **RTO $\le 30\text{ menit}$** | **RPO $\le 24\text{ jam}$ (harian) / $0\text{ data hilang}$ pada backup terbaru**.

---

## 1. Peran & Wewenang

* **Incident Commander (IC):** Memutuskan penghentian sementara layanan tulis (`maintenance mode`) dan menyetujui pemulihan dari cadangan (*restore*).
* **Database & Infra Lead:** Mengisolasi kontainer/jaringan database, memverifikasi checksum `SHA-256` arsip `pg_dump`, dan menjalankan `pg_restore`.
* **Crypto Verifier:** Memeriksa keutuhan rantai `HMAC-SHA-256` dan tanda tangan `Ed25519` pada arsip klaim pasca-pemulihan.

---

## 2. Alur Eksekusi & *Decision Points*

### Fase 1 — Deteksi & Penilaian Integritas (`T+0` s.d. `T+5 menit`)
1. Periksa alert `DET-003` dan pastikan apakah payload SQLi/XSS tertolak aman (`prisma.item.findMany` + JSX escaping) atau terdapat indikasi akses langsung ke PostgreSQL oleh akun admin/host nakal (`RSK-01`).
2. Verifikasi integritas rantai & amplop kriptografis:
   * Jalankan `verify_authenticated_chain()` (`HMAC-SHA-256`) dan `verify_envelope_signature_only()` (`Ed25519`).
3. **Decision Point 1 (`Apakah integritas basis data/rantai terbukti rusak atau layanan DB lumpuh?`):**
   * *Jika probing SQLi/XSS tertolak 100% dan integritas DB utuh:* Blokir IP penyerang, simpan bukti log `DET-003`, dan tidak perlu rollback DB.
   * *Jika integritas DB rusak, tabel terhapus, atau layanan DB terganggu:* Lanjutkan ke **Fase 2 (Isolasi & Pemulihan Cadangan)**.

### Fase 2 — Penahanan & Isolasi (`T+5` s.d. `T+10 menit`)
1. Hentikan akses tulis ke layanan web / putuskan proxy edge Caddy agar kerusakan tidak menyebar.
2. Ambil *forensic snapshot* dari state database yang rusak sebelum menimpa/memulihkan, serta periksa log `caddy` dan `auth.log` untuk mencari jalur masuk.
3. Putar ulang kredensial `POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, dan kunci master eksternal bila terindikasi kebocoran host.

### Fase 3 — Pemulihan Terverifikasi (*Verified Recovery*) (`T+10` s.d. `T+25 menit`)
1. Ambil salinan cadangan `pg_dump` terbaru dari penyimpanan terpisah (`/Volumes/...` atau off-host backup).
2. **Decision Point 2 (`Apakah checksum SHA-256 dump cocok 100%?`):**
   * *Ya:* Lakukan `pg_restore` ke instans PostgreSQL 18 bersih, lalu verifikasi jumlah baris (`Item`, `Ulasan`, `user`) dan jalankan uji verifikasi tanda tangan `Ed25519` & `HMAC`.
   * *Tidak (dump korup):* Mundur satu generasi ke cadangan H-1 yang checksum-nya valid dan dokumentasikan selisih RPO.
3. Nyalakan kembali layanan di belakang proxy TLS 1.2/1.3 (`caddy`), verifikasi `curl -skI` dan `npm run test:run`.
