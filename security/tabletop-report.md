# Laporan Gladi Tabletop Tanggap Insiden & Keberlangsungan Layanan — TanahKita (`sec-0.3`)

* **Produk:** TanahKita — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua
* **Mahasiswa:** Yosafat Jacobus (`105224016`)
* **Mata Kuliah:** Keamanan Komputasi dan Siber (`CS5-2026`) — Tugas 3 (`sec-0.3`)
* **Tanggal Pelaksanaan Gladi:** `2026-12-18` (Simulasi terstruktur menggunakan skrip deteksi & skrip backup-restore nyata)
* **Playbook & BCP Acuan:** [`playbooks/ir-01-compromised-account-idor.md`](playbooks/ir-01-compromised-account-idor.md), [`playbooks/ir-02-db-tampering-ransomware-recovery.md`](playbooks/ir-02-db-tampering-ransomware-recovery.md), [`bcp.md`](bcp.md)

---

## 1. Skenario Gladi (*Inject Scenario*)

* **Konteks:** Menjelang sesi mediasi batas tanah ulayat di Distrik Kuala Kencana, sistem pemantauan log terpusat menerima rangkaian alert beruntun dari IP `198.51.100.77` dan `198.51.100.88`, disusul laporan bahwa ponsel seorang verifikator adat sempat tertinggal tanpa pengawasan dan terdapat kekhawatiran apakah oknum penyerang sempat mencoba mengubah data klaim `TK-2026-0001`.
* **Peserta & Peran Simulasi:**
  * *Incident Commander (IC):* Memimpin pengambilan keputusan pada tiap *decision point*.
  * *Security & Log Analyst:* Menjalankan `detector.py` & memeriksa bukti HTTP/proxy.
  * *DB & Crypto Custodian:* Menjalankan verifikasi integritas rantai/`Ed25519`, pencabutan kunci, serta `backup-restore-test.sh`.

---

## 2. Kronologi Gladi dari Deteksi hingga Pemulihan

| Waktu (`T+`) | Fase Insiden | Kejadian & Bukti Log | Keputusan (*Decision Point*) & Tindakan Tim |
| :---: | :--- | :--- | :--- |
| **`T+00:00`** | **Deteksi** | Mesin deteksi (`detector.py`) membunyikan **`DET-001` (`HIGH`, 5+ gagal login)**, **`DET-002` (`HIGH`, 3+ IDOR `PATCH /api/v1/item/[id]`)**, **`DET-003` (`CRITICAL`, SQLi `%' OR 1=1-- `)**, dan **`DET-004` (`MEDIUM`, probing `403 /api/v1/pengguna`)**. *(Sementara 2 alert warga salah ketik sandi & pencarian `--` wajar tidak memicu alert karena rule tuning).* | Analyst menaikkan insiden ke **IC** dan memicu Playbook **IR-01** & **IR-02** secara paralel. |
| **`T+04:00`** | **Triase** | Pemeriksaan kode dan respons HTTP membuktikan kueri SQLi `?q=` mengembalikan `[]` (aman berkat Prisma parameterized query) dan IDOR ke `item/{1..4}` ditolak `404` berkat `cakupanItem(p)`. Namun ponsel perangkat salah satu pemegang kunci dicurigai sempat diakses pihak lain. | **Decision Point 1 (IR-01):** Karena ada potensi paparan sesi dan kunci perangkat, IC memerintahkan **Containment penuh** (pencabutan sesi + rotasi darurat kunci). |
| **`T+08:00`** | **Penahanan (*Containment*)** | 1) Operator memblokir IP `198.51.100.24`, `.77`, `.88` di aturan edge proxy/firewall.<br>2) Menghapus sesi user terdampak di tabel `"session"` PostgreSQL.<br>3) Menjalankan **`handle_key_compromise()`** (`asymmetric_keys.py`): kunci terdampak dicabut (**`REVOKED`**) dan berkas `.pem` ditimpa + dimusnahkan. | Pencabutan berlangsung bersih; uji coba tanda tangan memakai kunci lama langsung melempar `KeyRevokedError`. |
| **`T+13:00`** | **Verifikasi Integritas & Restore Test** | Untuk memastikan tidak ada kerusakan diam-diam di basis data utama sebelum sesi mediasi dimulai, Custodian menjalankan `verify_and_open_claim_envelope()` (`Ed25519` + `AES-256-GCM`) dan menguji pemulihan arsip backup `pg_dump` terbaru via `backup-restore-test.sh`. | **Decision Point 2 (IR-02):** Checksum SHA-256 dump (`059b662e...4c02a2`) cocok 100%, `pg_restore` selesai dalam **`0.414 detik`**, dan seluruh baris tabel (`Item=6`, `Ulasan=6`, `user=4`) identik. |
| **`T+18:00`** | **Pemulihan (*Recovery*)** | Custodian mendaftarkan fingerprint `SHA256:...` kunci pengganti baru ke `TrustedKeyRegistry` melalui verifikasi langsung dengan pemegang otoritas adat, lalu menjalankan `npm run test:run` (`49/49` lulus) dan `pytest` (`29 passed, 1 xfailed`). | Seluruh pemeriksaan regresi keamanan dan kriptografi lulus. |
| **`T+22:00`** | **Layanan Normal** | IC menyatakan sistem kembali normal di belakang reverse proxy Caddy TLS 1.2/1.3 + HSTS sebelum mediasi adat dimulai. | Insiden ditutup dan masuk ke tinjauan pasca-insiden. |

---

## 3. Evaluasi RTO & RPO vs Target (`bcp.md`)

| Parameter | Target (`bcp.md`) | Hasil Gladi Tabletop | Evaluasi |
| :--- | :---: | :---: | :--- |
| **RTO (*Recovery Time Objective*)** | **$\le 30\text{ menit}$** | **`22 menit`** (termasuk verifikasi log, *key compromise handling*, restore DB `0.414 detik`, & uji regresi) | **TERCAPAI** (margin aman 8 menit) |
| **RPO (*Recovery Point Objective*)** | **$\le 24\text{ jam}$** | **`0` kehilangan data** pada dataset uji saat restore divalidasi (`6/6` Item, `6/6` Ulasan, `4/4` User) | **TERCAPAI** |

---

## 4. Temuan & Empat Perbaikan Konkret dari Hasil Gladi

1. **Sinkronisasi Pengaliran Log Aplikasi (`TANAHKITA_SECURITY_LOG_FILE`):** Sebelum gladi, log keamanan aplikasi hanya tercetak ke *stdout/stderr* Next.js. **Perbaikan diterapkan:** menambahkan dukungan `TANAHKITA_SECURITY_LOG_FILE` di `compose.yaml` & `src/lib/log-keamanan.ts` agar pengumpulan oleh `detector.py` instan tanpa *parsing* log container campuran.
2. **Penambahan Skrip Demo Deteksi Mandiri (`simulate_attacks.py`):** Sebelumnya operator perlu membaca log mentah secara manual untuk membedakan False Positive. **Perbaikan diterapkan:** `detector.py` & `rules.yaml` memisahkan threshold *raw* vs *tuned*, memangkas *false positive* dari `2` menjadi `0`.
3. **Otomasi Verifikasi Baris Saat Restore (`backup-restore-test.sh`):** Skrip `pg_restore` saja belum cukup membuktikan data utuh tanpa membandingkan jumlah baris tabel inti. **Perbaikan diterapkan:** skrip kini otomatis memverifikasi SHA-256 dump serta kesetaraan jumlah baris `Item`, `Ulasan`, dan `user`.
4. **Rencana Peningkatan Berikutnya (Pasca-`sec-0.3`):** Menambahkan skrip `revoke-user-sessions.sh` siap pakai bagi operator agar kueri `DELETE FROM "session"` tidak diketik manual saat tekanan insiden, serta mengaktifkan `WAL archiving` untuk RPO $\le 15\text{ menit}$ pada deployment produksi.
