# Playbook Tanggap Insiden IR-01: Kompromi Akun, Brute-Force, & Percobaan IDOR / Eskalasi Hak

* **Produk:** TanahKita (`sec-0.3`)
* **Pemicu Deteksi:** Alert `DET-001` (Brute-Force Login), `DET-002` (Enumerasi IDOR), `DET-004` (Probing Endpoint Admin), atau laporan pencurian perangkat / kunci privat `Ed25519`/`X25519` Tetua Adat (`RSK-02` & `RSK-03`).
* **Target Pemulihan:** **RTO $\le 30\text{ menit}$** | **RPO $\le 15\text{ menit}$ / $0$ transaksi tervalidasi hilang**.

---

## 1. Peran & Tanggung Jawab (*Incident Roles*)

| Peran | Penanggung Jawab (Contoh Peran Produk) | Wewenang & Tugas Utama |
| :--- | :--- | :--- |
| **Incident Commander (IC)** | Kepala Pengelola Sistem TanahKita | Mengambil keputusan eskalasi, penahanan akun/IP, dan persetujuan pengaktifan kembali layanan. |
| **Security Analyst / Responder** | Operator Keamanan & Infrastruktur | Menganalisis log terpusat (`detector.py`), memblokir IP di firewall/proxy, & mencabut sesi PostgreSQL. |
| **Crypto & Data Custodian** | Perwakilan Lembaga / Tetua Adat Terpercaya | Memverifikasi pencabutan kunci `Ed25519` (`handle_key_compromise()`) & menerbitkan pasangan kunci pengganti secara luring. |
| **Comms Lead** | Pendamping Hukum / Admin Komunitas | Mengabari pemilik klaim marga terkait jika terjadi perubahan data atau perlunya verifikasi ulang. |

---

## 2. Alur Eksekusi & *Decision Points*

### Fase 1 — Deteksi & Triase (`T+0` s.d. `T+5 menit`)
1. Evaluasi log terpusat dengan `python3 security/detection/detector.py --log <path_log>`.
2. Cocokkan IP sumber dan `userId` antara log aplikasi (`tanahkita-web`) dan log proxy Caddy.
3. **Decision Point 1 (`Apakah serangan berasal dari IP luar tanpa sesi valid atau akun internal yang terkompromi?`):**
   * *Jika IP eksternal belum login (`DET-001` / `401`):* Blokir IP sementara di `ufw` / proxy Caddy dan lanjutkan pemantauan.
   * *Jika aktor sudah memiliki sesi login valid (`DET-002` / `DET-004`) atau perangkat Tetua Adat dicurigai bocor:* Segera masuk ke **Fase 2 (Containment)**.

### Fase 2 — Penahanan (*Containment*) (`T+5` s.d. `T+12 menit`)
1. **Pencabutan Sesi Instan (Better Auth DB Session):**
   Hapus seluruh sesi aktif pengguna terdampak langsung di PostgreSQL 18 (`produk`):
   ```sql
   DELETE FROM "session" WHERE "userId" = '<USER_ID_TERDAMPAK>';
   ```
2. **Pencabutan Kunci Kriptografi Bocor (`Kriptografi/src/asymmetric_keys.py`):**
   Bila kunci privat `Ed25519` atau `X25519` dicurigai bocor/hilang, jalankan `handle_key_compromise(compromised_key_id, replacement_key_id, reason="COMPROMISED")`:
   * Status kunci lama otomatis menjadi **`REVOKED`** (verifikasi maupun tanda tangan baru ditolak `KeyRevokedError`).
   * Berkas kunci `.pem` lama ditimpa byte acak + nol lalu dimusnahkan (`destroy_private_key`).
3. **Audit Perubahan Data:** Periksa tabel `Item` dan `Ulasan` untuk memastikan kontrol anti-IDOR `cakupanItem(p)` memblokir seluruh mutasi lintas pemilik (`0` baris asing terubah).

### Fase 3 — Pemberantasan & Pemulihan (*Eradication & Recovery*) (`T+12` s.d. `T+22 menit`)
1. Wajibkan reset kata sandi akun terdampak (hash ulang via `scrypt` / `Argon2id` $\ge 15$ karakter).
2. Jika kunci asimetris dicabut, daftarkan fingerprint `SHA256:...` kunci pengganti baru ke `TrustedKeyRegistry` melalui verifikasi tatap muka/saluran tepercaya.
3. Jalankan uji akses pasca-insiden (`npm run test:run` dan `pytest Kriptografi/tests -v`) sebelum menyatakan sistem bersih.

### Fase 4 — Pasca-Insiden (*Lessons Learned*)
* Simpan potongan log insiden (tanpa kata sandi/token), catat garis waktu penanganan di laporan pasca-insiden, dan perbarui ambang aturan di `security/detection/rules.yaml` bila ditemukan teknik bypass baru.
