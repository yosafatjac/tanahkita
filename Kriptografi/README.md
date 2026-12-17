# Komponen Kriptografi Terintegrasi — TanahKita (`v0.1` $\rightarrow$ `v0.2` $\rightarrow$ `v0.3`)

**Produk:** TanahKita (Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua — Kabupaten Mimika)  
**Pengembang:** Yosafat Jacobus (NIM: `105224016`)  
**Mata Kuliah:** Kriptografi (`052357` — Kelas CS5-2026) — Tugas 1 (`v0.1`), Tugas 2 (`v0.2`), & Tugas 3 (`v0.3`)  
**Dokumen Keputusan Desain:** Lihat **[`KEPUTUSAN.md`](./KEPUTUSAN.md)** untuk pemetaan `Kebutuhan → Mekanisme → Alasan`, diagram alur data `v0.3`, tabel peran kunci, perbandingan alternatif + bukti pengukuran nyata, dan siklus hidup kunci + penanganan kunci bocor.

---

## 1. Deskripsi Produk dan Perkembangan Komponen (`v0.1` ke `v0.3`)

**TanahKita** dirancang untuk mencatat dan melindungi bukti penguasaan tanah ulayat bagi masyarakat adat di Papua (khususnya wilayah Timika/Kabupaten Mimika) yang belum bersertifikat BPN. Sistem ini **bukan pengganti sertifikat resmi BPN**, melainkan sarana dokumentasi pembuktian digital (*tamper-evident & authenticated evidence ledger*) yang mencegah pemalsuan dan perubahan sepihak atas batas adat lisan.

### Perkembangan dari Tugas 1 (`v0.1`) $\rightarrow$ Tugas 2 (`v0.2`) $\rightarrow$ Tugas 3 (`v0.3`):
1. **Tugas 1 (`v0.1` — Fondasi Integritas & CSPRNG):**
   - Sidik jari berkas bukti fisik dengan `SHA-256` (`src/hasher.py`).
   - Rantai riwayat klaim tanah berantai `SHA-256` (`src/chain.py`).
   - Pembangkitan token verifikasi & OTP tetua adat dengan CSPRNG `secrets` (`src/tokens.py`).
2. **Tugas 2 (`v0.2` — Integrasi AEAD, HMAC, Pemisahan Kunci HKDF, Allowlist, & Argon2id):**
   - **Manajemen Kunci CSPRNG di Luar Repositori & Pemisahan Kunci `HKDF-SHA256` (`src/key_manager.py`):** Kunci induk 256-bit disimpan di luar repo dengan izin `0600` dan diturunkan menjadi sub-kunci terpisah untuk AEAD dan HMAC.
   - **Validasi Masukan Allowlist & Normalisasi Kanonis (`src/validator.py`):** Menolak kolom asing, menolak nilai `bool` pada kolom numerik, dan menormalisasi Unicode NFC.
   - **Enkripsi Terautentikasi Arsip Klaim `AES-256-GCM` (`src/aead_archive.py`)**, **Rantai `HMAC-SHA-256` (`src/hmac_chain.py`)**, & **Password Hashing `Argon2id` (`src/password_security.py`)**.
3. **Tugas 3 (`v0.3` — Kriptografi Kunci Publik, Enkripsi Hibrida, Nirsangkal, & Siklus Hidup Kunci):**
   - **Manajemen Kunci Asimetris & Siklus Hidup Penuh (`src/asymmetric_keys.py`):** Mendukung pasangan kunci `Ed25519` (RFC 8032 / FIPS 186-5) dan `X25519` (RFC 7748), `TrustedKeyRegistry` dengan verifikasi keaslian kunci publik berbasis **SHA-256 fingerprint pinning**, penyimpanan privat di luar repo (`0600`), rotasi (`ROTATED`), pencabutan (`REVOKED`), pemusnahan (*overwrite + unlink*), serta prosedur darurat kunci bocor (`handle_key_compromise`).
   - **Amplop Hibrida & Pengesahan Nirsangkal (`src/hybrid_envelope.py`):** Menggabungkan sidik jari `SHA-256` Tugas 1, validasi `validator.py` Tugas 2, pertukaran kunci ephemeral **`X25519` + `HKDF-SHA256`** untuk menurunkan CEK 256-bit sekali pakai bagi `AES-256-GCM`, serta tanda tangan digital **`Ed25519`** oleh Tetua Adat (menutup keterbatasan `K2` kunci simetris bersama pada `v0.2`). Verifikasi tanda tangan dijalankan gagal-tertutup sebelum dekripsi dan dapat diperiksa auditor publik tanpa membuka isi rahasia.

---

## 2. Struktur Direktori Modul Kriptografi (`v0.3`)

```text
Kriptografi/
├── KEPUTUSAN.md               <-- [Tugas 2 & 3] Keputusan desain, alur hibrida, tabel peran kunci, benchmark, & lifecycle
├── README.md                  <-- Dokumentasi teknis, parameter, dan hasil pengujian v0.1, v0.2, & v0.3
├── src/
│   ├── __init__.py            <-- Ekspor terpadu komponen Tugas 1, Tugas 2, & Tugas 3
│   ├── hasher.py              <-- [Tugas 1] SHA-256 bytes, berkas chunked, & manifes sidik jari
│   ├── chain.py               <-- [Tugas 1] Struktur blok LandClaimRecord & LandRecordChain
│   ├── tokens.py              <-- [Tugas 1] Pembangkit token CSPRNG & OTP bebas modulo-bias
│   ├── key_manager.py         <-- [Tugas 2] Master key CSPRNG luar repo (0600), rotasi, & HKDF-SHA256
│   ├── validator.py           <-- [Tugas 2] Validasi allowlist ketat, normalisasi NFC, JSON kanonis
│   ├── aead_archive.py        <-- [Tugas 2] Enkripsi arsip klaim AES-256-GCM + AAD terhubung Tugas 1
│   ├── hmac_chain.py          <-- [Tugas 2] Rantai klaim berautentikasi HMAC-SHA-256 + compare_digest
│   ├── password_security.py   <-- [Tugas 2] Password hashing Argon2id (PHC) & kebijakan NIST 800-63B-4
│   ├── asymmetric_keys.py     <-- [Tugas 3] Ed25519/X25519, TrustedKeyRegistry (pinning), & lifecycle + compromise
│   └── hybrid_envelope.py     <-- [Tugas 3] Amplop hibrida X25519 + HKDF-SHA256 + AES-256-GCM + tanda tangan Ed25519
└── tests/
    ├── test_crypto.py         <-- [Tugas 1] 5 skenario uji regresi komponen dasar (tetap lulus)
    ├── test_tugas2.py         <-- [Tugas 2] 12 skenario uji otomatis AEAD, HMAC, HKDF, Allowlist, Argon2id
    └── test_tugas3.py         <-- [Tugas 3] 13 skenario uji otomatis Ed25519, X25519 hibrida, pinning, & lifecycle
```

---

## 3. Penanganan Kunci di Luar Repositori & Cara Menjalankan (Kriteria K2 & K3)

### A. Lokasi dan Izin Berkas Kunci Induk
Kunci induk **tidak pernah disimpan di dalam kode sumber maupun di dalam folder repositori `tanahkita`**. Secara bawaan, modul `key_manager.py` menyimpan dan membaca kunci induk 256-bit dari lokasi eksternal di SSD:
```text
/Volumes/For Apple/.secrets/tanahkita_master.key   (izin POSIX: 0600 / -rw-------)
```
Atau dapat diarahkan ke lokasi eksternal lain melalui variabel lingkungan `TANAHKITA_MASTER_KEY_FILE`. Fungsi `get_external_key_path()` secara otomatis memeriksa `path.relative_to(repo_root)` dan melempar `PermissionError` apabila path kunci berada di dalam direktori repositori.

### B. Petunjuk Menjalankan Pengujian Otomatis (`pytest` & `unittest`)

Jalankan seluruh **30 skenario pengujian otomatis** (5 Tugas 1 + 12 Tugas 2 + 13 Tugas 3) dari root repositori `tanahkita`:

```bash
# Menggunakan pytest pada lingkungan Python virtual:
"/Volumes/For Apple/Tugas & Kuliah (Sept - Okt 2026)/4_Kriptografi_&_Cybersecurity/Phyton/kripto-105224016-pesanrahasia/.venv/bin/python" -m pytest Kriptografi/tests -v

# Atau menggunakan npm script bila pytest aktif di PATH:
npm run test:crypto
```

### C. Bukti Keluaran Eksekusi Terminal (`pytest -v`):

```text
============================= test session starts ==============================
platform darwin -- Python 3.9.6, pytest-8.4.2, pluggy-1.6.0
collected 30 items

Kriptografi/tests/test_crypto.py::TestTanahKitaCrypto::test_1_sha256_deterministic_and_avalanche PASSED [  3%]
... (5/5 Tugas 1 PASSED) ...
Kriptografi/tests/test_tugas2.py::TestTanahKitaTugas2::test_01_external_key_csprng_and_hkdf_separation PASSED [ 20%]
... (11/12 Tugas 2 PASSED, 1 XFAIL K2 terdokumentasi) ...
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_01_end_to_end_hybrid_seal_sign_verify_open_positive PASSED [ 60%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_02_public_key_authenticity_fingerprint_pinning PASSED [ 63%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_03_negative_forged_signature_rejected PASSED [ 66%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_04_negative_wrong_public_key_impersonation_rejected PASSED [ 70%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_05_negative_tampered_ciphertext_or_header_rejected PASSED [ 73%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_06_negative_wrong_recipient_cannot_decrypt_while_public_can_verify PASSED [ 76%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_07_negative_context_swap_aad_rejected PASSED [ 80%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_08_ephemeral_x25519_forward_secrecy_uniqueness PASSED [ 83%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_09_lifecycle_external_storage_and_strict_permissions PASSED [ 86%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_10_lifecycle_key_rotation_history_and_new_signing PASSED [ 90%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_11_lifecycle_key_compromise_revocation_destruction_replacement PASSED [ 93%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_12_benefit_before_vs_after_closes_k2_non_repudiation PASSED [ 96%]
Kriptografi/tests/test_tugas3.py::TestTanahKitaTugas3::test_13_negative_document_tamper_breaks_tugas1_hash_link PASSED [100%]

======================== 29 passed, 1 xfailed in 0.15s =========================
```

---

## 5. Tabel Skenario Uji Tugas 3 (`test_tugas3.py` — `v0.3`)

| Kode | Nama Fungsi Uji | Jenis / Kriteria | Skenario & Respons yang Diverifikasi | Status |
| :---: | :--- | :---: | :--- | :---: |
| **T3-01** | `test_01_end_to_end_hybrid_seal_sign_verify_open_positive` | Positif (`A1`/`A3`) | Alur penuh `SHA-256` $\rightarrow$ `X25519+HKDF+AES-256-GCM` $\rightarrow$ `Ed25519`, lalu verifikasi & buka amplop utuh + nirsangkal | **PASSED** |
| **T3-02** | `test_02_public_key_authenticity_fingerprint_pinning` | Positif & Negatif (`A2`) | Pinning `SHA256:...` sah lulus; sidik jari salah atau `key_id` tak dikenal melempar `UntrustedKeyError` | **PASSED** |
| **T3-03** | `test_03_negative_forged_signature_rejected` | **Negatif (`A3`)** | Membalik 1 bit pada `signature_hex` langsung ditolak `InvalidSignature` (*fail-closed*) | **PASSED** |
| **T3-04** | `test_04_negative_wrong_public_key_impersonation_rejected` | **Negatif (`A3`)** | Penyerang menandatangani dengan kunci pribadi palsu sambil memakai ID kunci Tetua Adat $\rightarrow$ `InvalidSignature` | **PASSED** |
| **T3-05** | `test_05_negative_tampered_ciphertext_or_header_rejected` | **Negatif (`A3`)** | Modifikasi 1 bit `ciphertext_packet_hex` atau `ephemeral_public_key_hex` ditolak `InvalidSignature` sebelum dekripsi | **PASSED** |
| **T3-06** | `test_06_negative_wrong_recipient_cannot_decrypt_while_public_can_verify` | **Negatif + Publik (`A1`)** | Auditor publik memverifikasi tanda tangan `Ed25519` tanpa dekripsi; penerima X25519 lain gagal membuka amplop (`ValueError`) | **PASSED** |
| **T3-07** | `test_07_negative_context_swap_aad_rejected` | **Negatif (`A3`)** | Memindahkan amplop Marga Magal ke konteks Marga Beanal ditolak *fail-closed* (`ValueError`) | **PASSED** |
| **T3-08** | `test_08_ephemeral_x25519_forward_secrecy_uniqueness` | Positif (`A1`) | Dua enkripsi berurutan payload identik menghasilkan kunci ephemeral dan paket ciphertext berbeda | **PASSED** |
| **T3-09** | `test_09_lifecycle_external_storage_and_strict_permissions` | Batas & Negatif (`B3`) | Kunci privat tersimpan di luar repo berizin `0600`; keystore dalam repo atau izin `0644` ditolak `KeyStorageError` | **PASSED** |
| **T3-10** | `test_10_lifecycle_key_rotation_history_and_new_signing` | Positif & Negatif (`B3`) | Kunci `ROTATED` tetap memverifikasi arsip historis, ditolak untuk tanda tangan baru (`KeyRegistryError`), kunci baru aktif | **PASSED** |
| **T3-11** | `test_11_lifecycle_key_compromise_revocation_destruction_replacement` | Darurat (`B3`) | `handle_key_compromise()` mencabut kunci (`KeyRevokedError`), memusnahkan berkas privat di disk, & menerbitkan kunci baru | **PASSED** |
| **T3-12** | `test_12_benefit_before_vs_after_closes_k2_non_repudiation` | **Manfaat (`B4`)** | Membuktikan celah `v0.2` (admin pemegang kunci HMAC bisa memalsukan marga) tertutup oleh nirsangkal `Ed25519` pada `v0.3` | **PASSED** |
| **T3-13** | `test_13_negative_document_tamper_breaks_tugas1_hash_link` | **Negatif (`A1`/`A3`)** | Perubahan 1 byte dokumen fisik terhadap amplop sah memicu `InvalidTag` lewat sambungan `verify_hash` Tugas 1 | **PASSED** |

---

## 4. Tabel Skenario Uji dan Respons Kondisi Tidak Sah (Kriteria K4)

| Kode Uji | Nama Fungsi Uji (`test_tugas2.py`) | Jenis Uji | Masukan & Kondisi yang Diuji | Respons / Galat yang Diharapkan | Hasil Aktual | Status |
| :---: | :--- | :---: | :--- | :--- | :--- | :---: |
| **T2-01** | `test_01_external_key_csprng_and_hkdf_separation` | Positif & Batas | Pembangkitan kunci induk di luar repo, pemeriksaan mode `0600`, penurunan sub-kunci HKDF AEAD vs HMAC, dan rotasi kunci | Berkas kunci di luar repo dengan mode `0o600`; `aead_key != hmac_key` (masing-masing 32 byte) | Lokasi luar repo terverifikasi (`0o600`), sub-kunci HKDF terpisah sempurna | **PASSED** |
| **T2-02** | `test_02_integrated_aead_and_hmac_roundtrip_positive` | Positif Terintegrasi | Klaim Marga Magal (`TK-2026-0001`) + dokumen surat adat melewati `validator` $\rightarrow$ `hasher` (T1) $\rightarrow$ `AES-256-GCM` $\rightarrow$ `HMAC-SHA-256` chain | Dekripsi mengembalikan klaim & manifes utuh; verifikasi rantai HMAC mengembalikan `(True, None)` | Data klaim, digest SHA-256 Tugas 1, dan tag rantai HMAC cocok 100% | **PASSED** |
| **T2-03** | `test_03_nonce_uniqueness_across_encryptions` | Positif Parameter | Enkripsi dua kali atas *plaintext* dan *AAD* klaim yang identik | Menghasilkan 2 nonce 12-byte berbeda dan 2 paket ciphertext berbeda | `nonce1 != nonce2` dan `p1 != p2` | **PASSED** |
| **T2-04** | `test_04_negative_tamper_ciphertext_and_tag_rejected` | **Negatif (`E1` & `E2`)** | Membalik 1 bit pada byte ke-20 ciphertext (`E1`) dan 1 bit pada byte terakhir tag GCM (`E2`) | Ditolak secara *fail-closed* dengan exception `cryptography.exceptions.InvalidTag` tanpa mengeluarkan plaintext | Keduanya langsung melempar `InvalidTag` | **PASSED** |
| **T2-05** | `test_05_negative_tamper_nonce_and_truncated_packet` | **Negatif (`E3` & `E5`)** | Membalik 1 bit pada byte pertama nonce (`E3`) dan memotong paket menjadi 20 byte (`< 28` byte minimum, `E5`) | Nonce berubah melempar `InvalidTag`; paket terpotong melempar `ValueError` sebelum dekripsi | `InvalidTag` pada `E3` dan `ValueError` pada `E5` | **PASSED** |
| **T2-06** | `test_06_negative_aad_context_swap_rejected` | **Negatif (`E4` — AAD)** | Mencoba membuka paket arsip Marga Magal (`TK-2026-0001`) menggunakan konteks AAD klaim Marga Beanal (`TK-2026-0002`) | Ditolak secara *fail-closed* dengan `InvalidTag` karena AAD tidak cocok | Melempar `InvalidTag` | **PASSED** |
| **T2-07** | `test_07_negative_wrong_key_and_cross_purpose_key_rejected` | **Negatif Kunci** | Membuka paket AEAD dengan kunci acak salah dan dengan sub-kunci `hmac_key` (uji pemisahan kunci HKDF) | Keduanya ditolak dengan `InvalidTag` | Keduanya melempar `InvalidTag` | **PASSED** |
| **T2-08** | `test_08_negative_insider_threat_k1_closed_and_no_side_effects` | **Negatif Rantai HMAC** | Admin nakal mengubah `marga` di Blok #1 lalu menghitung ulang seluruh SHA-256 tanpa kunci HMAC | Verifikasi mengembalikan `(False, 1, "Autentikasi HMAC gagal di Blok #1...")` dan daftar tag tidak berubah (tanpa efek samping) | Terdeteksi tepat di indeks `1`; state `tags` tetap utuh | **PASSED** |
| **T2-09** | `test_09_integration_break_between_tugas1_and_tugas2_detected` | **Negatif Sambungan T1–T2** | Mengenkripsi amplop yang `manifest_hash` Tugas 1-nya diputus/diubah sebelum masuk ke AEAD | Saat dibuka, pemeriksaan silang `verify_hash` Tugas 1 mendeteksi ketidakcocokan dan melempar `InvalidTag` | Melempar `InvalidTag` | **PASSED** |
| **T2-10** | `test_10_allowlist_and_strict_type_validation_negative` | **Negatif Allowlist** | Mengirim `{"luas_hektar": True}` (`bool`), kolom asing `{"is_admin": True}`, dan aksi di luar daftar resmi | `bool` ditolak dengan `TypeError`; kolom/aksi asing ditolak dengan `ValueError` | Seluruh masukan tidak sah ditolak sebelum menyentuh fungsi kriptografi | **PASSED** |
| **T2-11** | `test_11_argon2id_password_hashing_and_nist_policy` | Positif & Negatif Sandi | Hash & verifikasi sandi `Argon2id`, uji sandi salah, PHC rusak, sandi $< 15$ karakter, dan sandi di daftar bocor | Sandi sah `True`; sandi salah/rusak `False` (*fail-closed*); sandi pendek/bocor melempar `ValueError` | Sesuai harapan 100% | **PASSED** |
| **T2-12** | `test_12_limitation_k2_shared_key_holder_forgery_xfail` | **Batas Desain (`XFAIL`)** | Pemegang kunci simetris HMAC di server mengubah blok dan menandatangani ulang dengan kunci yang sama | Mendokumentasikan keterbatasan `K2` (kunci bersama belum memberi sifat nirsangkal; diselesaikan dengan Ed25519 di Tugas 3) | Tercatat sebagai `XFAIL (strict=True)` | **XFAIL** |
