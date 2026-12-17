# Dokumen Keputusan Desain Kriptografi (`KEPUTUSAN.md`) — TanahKita `v0.2`

* **Produk:** **TanahKita** (Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua — Kabupaten Mimika)
* **Pengembang:** Yosafat Jacobus (NIM: `105224016`)
* **Mata Kuliah:** Kriptografi (`052357` — Kelas CS5-2026) — Tugas 2
* **Penanda Rilis:** `v0.2`

---

## 1. Pemetaan Kebutuhan $\rightarrow$ Mekanisme $\rightarrow$ Alasan (Kriteria K1)

Tabel berikut memetakan setiap aset data pada produk **TanahKita** dari kebutuhan keamanannya ke mekanisme kriptografi yang dipilih beserta alasan teknis pemilihannya:

| No | Aset Data pada Produk TanahKita | Kebutuhan Keamanan Utama | Mekanisme & Pustaka yang Dipilih | Alasan Pemilihan Mekanisme & Mengapa Alternatif Lain Ditolak | Status Implementasi |
| :-: | :--- | :--- | :--- | :--- | :-: |
| **1** | **Arsip Bukti Klaim & Surat Kesepakatan Batas Adat Sensitif** *(Koordinat batu keramat, berita acara mediasi internal marga, dan manifes dokumen)* | **Kerahasiaan (*Confidentiality*)**, **Integritas (*Integrity*)**, & **Pengikatan Konteks (*Context Binding*)** | **AEAD `AES-256-GCM`** (`cryptography.hazmat.primitives.ciphers.aead.AESGCM`) dengan AAD `claim_id\|marga\|lokasi` | • Satu primitif terpadu (RFC 5116 / NIST SP 800-38D) yang menjamin kerahasiaan sekaligus mendeteksi modifikasi 1-bit pun secara *fail-closed* (`InvalidTag`).<br>• **Mengapa bukan AES-ECB?** Deterministik; membocorkan pola blok yang sama.<br>• **Mengapa bukan AES-CBC / AES-CTR murni?** Tidak memiliki integritas; rentan serangan *bit-flipping* (mengubah luas hektar tanpa kunci) dan *padding oracle* (Vaudenay 2002). | **Diterapkan (`v0.2`)** pada [`aead_archive.py`](src/aead_archive.py) |
| **2** | **Rantai Riwayat Status Klaim Tanah (`LandRecordChain`)** *(Kronologi pendaftaran, verifikasi tetua adat, dan penyelesaian sengketa)* | **Integritas Berantai (*Tamper-Evident*)** & **Autentikasi Asal Data (*Data Origin Authentication*)** terhadap *Insider Threat* (`RSK-01`) | **MAC `HMAC-SHA-256`** (`hmac.new` + `hashlib.sha256`) & perbandingan waktu-konstan `hmac.compare_digest` | • Rantai riwayat perlu dibaca oleh proses audit namun tidak boleh diubah atau dihitung ulang oleh admin database nakal tanpa kunci.<br>• **Mengapa SHA-256 murni (`v0.1`) tidak cukup?** Tanpa kunci, orang dalam yang memiliki akses database (`THR-02`) dapat memodifikasi nama marga di Blok #1 lalu menghitung ulang seluruh hash rantai.<br>• **Mengapa bukan `SHA-256(kunci \|\| pesan)`?** Konstruksi *secret-prefix* rentan terhadap *Length Extension Attack* pada fungsi hash Merkle–Damgård; konstruksi dua lapis HMAC (`ipad`/`opad`, RFC 2104) menutup celah tersebut. | **Diterapkan (`v0.2`)** pada [`hmac_chain.py`](src/hmac_chain.py) |
| **3** | **Berkas Bukti Fisik Publik (Foto Patok & Peta Batas)** | **Integritas Sidik Jari (*Document Fingerprinting*)** | **Fungsi Hash `SHA-256`** (`hashlib.sha256`) | • Menghasilkan digest deterministik 256-bit dengan ketahanan *second-preimage* ($\approx 2^{256}$) dan *collision resistance* ($\approx 2^{128}$) sebagai sidik jari dokumen yang diikat ke dalam amplop AEAD dan rantai HMAC.<br>• **Mengapa bukan MD5 / SHA-1?** Keduanya sudah patah secara praktis terhadap tabrakan (*Wang 2004*, *SHAttered 2017*). | **Diterapkan (`v0.1` $\rightarrow$ Terintegrasi `v0.2`)** pada [`hasher.py`](src/hasher.py) |
| **4** | **Kata Sandi & PIN Akun Tetua Adat / Verifikator / Pemohon** | **Ketahanan Tebakan Offline (*Offline Cracking Resistance*)** saat basis data bocor | **Password Hashing `Argon2id`** (`cryptography.hazmat.primitives.kdf.argon2.Argon2id`, RFC 9106) + **Salt CSPRNG 16 Byte** | • Sengaja lambat dan *memory-hard* ($m = 19\,\text{MiB}, t = 2, p = 1$) untuk menahan serangan GPU/ASIC paralel.<br>• **Mengapa bukan Enkripsi (AES)?** Kata sandi tidak perlu pernah dikembalikan ke bentuk *plaintext*; jika kunci enkripsi bocor, seluruh kata sandi terbuka.<br>• **Mengapa bukan SHA-256 / HMAC?** Fungsi hash dan MAC dirancang sangat cepat (mikrodetik), sehingga GPU penyerang dapat menebak miliaran kandidat sandi per detik. | **Diterapkan (`v0.2`)** pada [`password_security.py`](src/password_security.py) |
| **5** | **Kunci Induk & Pemisahan Kunci Per Tujuan** | **Kerahasiaan Kunci & Isolasi Domain Kriptografi (*Key Separation*)** | **CSPRNG (`secrets.token_bytes(32)`)** di luar repo + **KDF `HKDF-SHA256` (RFC 5869)** | • Satu kunci tidak boleh dipakai langsung untuk dua primitif berbeda (AES-GCM dan HMAC) sesuai NIST SP 800-57 Bagian 5.2.<br>• `HKDF-SHA256` menurunkan sub-kunci independen secara kriptografis melalui label konteks `info` tanpa perlu menambah berkas kunci baru. | **Diterapkan (`v0.2`)** pada [`key_manager.py`](src/key_manager.py) |

---

## 2. Perbedaan Tegas: Enkripsi (AEAD) vs Hash vs MAC vs Password Hashing

Sesuai indikator capaian K1 Rubrik R2, berikut adalah matriks pembeda teknis keempat primitif kriptografi dan alasan mengapa ketiganya tidak boleh dipertukarkan pada produk **TanahKita**:

| Aspek Pembanding | Fungsi Hash (`SHA-256`) | MAC (`HMAC-SHA-256`) | Enkripsi Terautentikasi / AEAD (`AES-256-GCM`) | Password Hashing (`Argon2id`) |
| :--- | :--- | :--- | :--- | :--- |
| **Kebutuhan Kunci** | **Tanpa kunci** | **1 Kunci rahasia simetris** (32 B) | **1 Kunci rahasia simetris** (32 B) + **Nonce unik** (12 B) | **Tanpa kunci rahasia**; memakai **Salt acak publik** (16 B) per pengguna |
| **Sifat Pembalikan (*Reversibility*)** | Satu arah (*one-way*) | Satu arah (*one-way tag*) | **Dua arah (*reversible*)** bagi pemegang kunci bila tag valid | Satu arah (*one-way*) |
| **Kecepatan Komputasi** | Sangat cepat ($\sim\mu\text{s}$) | Sangat cepat ($\sim\mu\text{s}$) | Sangat cepat ($\sim\mu\text{s}$, dipercepat AES-NI/ARMv8 Crypto) | **Sengaja lambat & boros memori** ($\sim\text{ puluhan ms}$, $19\,\text{MiB}$ RAM) |
| **Jaminan Keamanan yang Diberikan** | Integritas *hanya bila* digest pembanding disimpan di saluran tepercaya | **Integritas + Autentikasi Asal Data** (hanya pemegang kunci yang dapat membuat/memeriksa tag) | **Kerahasiaan + Integritas + Autentikasi Asal** atas *plaintext* dan konteks *AAD* | Melindungi kata sandi berentropi rendah dari tebakan massal (*brute-force* / *rainbow table*) |
| **Penerapan pada TanahKita** | Menghitung sidik jari berkas surat/foto patok (`content_sha256` di `hasher.py`) | Mengunci setiap blok riwayat tanah adat di `hmac_chain.py` agar tidak bisa dipalsukan oleh admin DB tanpa kunci | Membungkus amplop arsip klaim + manifes sidik jari di `aead_archive.py` dengan AAD `claim_id\|marga\|lokasi` | Menyimpan hash kata sandi Tetua Adat, Verifikator, dan Pemohon di `password_security.py` |

---

## 3. Spesifikasi Parameter Kriptografi & Arsitektur Integrasi Tugas 1 $\rightarrow$ Tugas 2 (Kriteria K2 & K3)

### A. Alur Integrasi Komponen Tugas 1 dan Tugas 2
Komponen Tugas 2 (`v0.2`) tidak berdiri terpisah, melainkan memanggil langsung fungsi dan struktur data Tugas 1 (`v0.1`):

```mermaid
flowchart LR
    subgraph T1["Komponen Tugas 1 (v0.1)"]
        H1["hasher.py: create_document_fingerprint & verify_hash"]
        C1["chain.py: LandClaimRecord.calculate_hash & LandRecordChain"]
        TK1["tokens.py: CSPRNG secrets"]
    end

    subgraph T2["Komponen Lanjutan Tugas 2 (v0.2)"]
        VAL["validator.py: Allowlist & Kanonisasi NFC JSON"]
        KM["key_manager.py: Master Key Luar Repo (0600) + HKDF-SHA256"]
        AEAD["aead_archive.py: AES-256-GCM (nonce 12B || ct || tag 16B)"]
        HMAC["hmac_chain.py: AuthenticatedLandRecordChain (HMAC-SHA-256)"]
        PWD["password_security.py: Argon2id (m=19456, t=2, p=1)"]
    end

    VAL --> H1
    H1 --> AEAD
    KM -->|"info: aead-arsip"| AEAD
    KM -->|"info: hmac-rantai"| HMAC
    C1 --> HMAC
```

1. **Pola Integrasi Data Berlapis & Kunci Mengalir:**
   - Saat mengarsipkan klaim (`encrypt_claim_archive`), masukan pengguna terlebih dahulu melewati `validate_and_normalize_claim_payload()` (validasi *allowlist*), kemudian memanggil `create_document_fingerprint()` dari **Tugas 1 (`hasher.py`)** untuk menghasilkan manifes SHA-256 dokumen. Amplop gabungan tersebut diserialisasi secara kanonis (`canonicalize_json_bytes`) lalu dienkripsi dengan **`AES-256-GCM`** menggunakan sub-kunci dari `derive_aead_key()`.
   - Saat membuka arsip (`decrypt_claim_archive`), setelah tag GCM dan AAD diverifikasi oleh `AESGCM.decrypt()`, fungsi memanggil kembali `verify_hash()` dari **Tugas 1 (`hasher.py`)** untuk memvalidasi keutuhan `manifest_hash` dan `content_sha256`. Apabila sambungan ke fungsi Tugas 1 diputus atau dirusak, pengujian `test_09_integration_break_between_tugas1_and_tugas2_detected` langsung gagal dengan `InvalidTag`.
   - Pada rantai riwayat (`AuthenticatedLandRecordChain`), penambahan blok memanggil `LandRecordChain.add_record()` dan `record.calculate_hash()` dari **Tugas 1 (`chain.py`)**, lalu mengunci blok tersebut secara berantai menggunakan `HMAC-SHA-256` (`prev_tag || "|" || block_sha256`).

### B. Tabel Parameter Teknis Kriptografi

| Komponen / Algoritma | Parameter | Nilai pada TanahKita `v0.2` | Standar Acuan & Alasan Teknis |
| :--- | :--- | :--- | :--- |
| **Kunci Induk (*Master Key*)** | Sumber & Panjang | `secrets.token_bytes(32)` (**256 bit / 32 byte**) | CSPRNG sistem operasi (`/dev/urandom`); disimpan di luar repo (`/Volumes/For Apple/.secrets/tanahkita_master.key`) dengan izin `0600`. |
| **Pemisahan Kunci (`HKDF-SHA256`)** | `salt` & `info` | • `salt`: `b"TanahKita-Mimika-Papua-HKDF-Salt-v0.2"`<br>• `info` AEAD: `b"tanahkita:v0.2:aead-arsip-aes256gcm"`<br>• `info` HMAC: `b"tanahkita:v0.2:hmac-rantai-sha256"`<br>• Panjang sub-kunci: **32 byte (256 bit)** | **RFC 5869 & NIST SP 800-57 Bagian 5.2**: Mencegah pemakaian ulang satu kunci pada dua algoritma berbeda tanpa perlu mengelola banyak berkas kunci. |
| **AEAD (`AES-256-GCM`)** | • Panjang Kunci<br>• Panjang Nonce<br>• Panjang Tag<br>• Format Paket<br>• Struktur AAD | • Kunci: **256 bit (32 byte)**<br>• Nonce: **96 bit (12 byte)** dari `os.urandom(12)` per enkripsi<br>• Tag: **128 bit (16 byte)**<br>• Paket: `nonce (12B) \|\| ciphertext (nB) \|\| tag (16B)`<br>• AAD: `b"tanahkita:v0.2\|claim_id=<ID>\|marga=<Marga>\|lokasi=<Lokasi>"` | **NIST SP 800-38D & RFC 5116**: Nonce 96-bit adalah ukuran paling efisien karena langsung masuk ke counter $J_0 = \text{nonce} \parallel 0^{31}1$ tanpa perlu di-hash ulang oleh GHASH. AAD mengikat ciphertext pada identitas klaim agar paket arsip Marga Magal tidak dapat dipindahkan ke klaim Marga Beanal. |
| **MAC (`HMAC-SHA-256`)** | • Panjang Kunci<br>• Konstruksi Pesan<br>• Verifikasi | • Kunci: **256 bit (32 byte)**<br>• Pesan: `bytes.fromhex(prev_tag) + b"\|" + record.calculate_hash().encode("utf-8")`<br>• Verifikasi: `hmac.compare_digest(expected, stored)` | **RFC 2104**: Mengikat urutan kronologis blok sebelumnya (`prev_tag`) dan isi blok saat ini; `compare_digest` mencegah *timing side-channel attack*. |
| **Password Hashing (`Argon2id`)** | • Memori (`m`)<br>• Iterasi (`t`)<br>• Paralelisme (`p`)<br>• Salt & Output | • `memory_cost`: **19456 KiB (19 MiB)**<br>• `iterations`: **2**<br>• `lanes`: **1**<br>• Salt: **16 byte** CSPRNG; Output: **32 byte** | **RFC 9106 & OWASP Password Storage Cheat Sheet (2026)**: Profil minimum pertama OWASP untuk Argon2id; kebijakan panjang sandi minimal **15 karakter** mengikuti **NIST SP 800-63B-4 (Agustus 2025)**. |

---

## 4. Analisis Akibat Penyalahgunaan Parameter pada Produk TanahKita (Kriteria K5)

### A. Mengapa Nonce Berulang (*Nonce Reuse*) pada AES-256-GCM Berakibat Fatal bagi TanahKita?
Apabila fungsi `encrypt_bytes_aead` salah diimplementasikan sehingga memakai nonce 12-byte yang tetap atau berulang untuk dua arsip klaim tanah berbeda di bawah kunci AEAD yang sama, terjadi **dua kehancuran keamanan sekaligus**:

1. **Kehancuran Kerahasiaan Total (*Two-Time Pad Attack* pada Komponen CTR):**
   - Di balik layar, `AES-256-GCM` mengenkripsi *plaintext* menggunakan mode aliran `AES-CTR` dengan *keystream* $KS = E_K(\text{nonce} \parallel \text{counter})$.
   - Jika dua arsip klaim $P_1$ (mis. batas tanah keramat Marga Magal) dan $P_2$ (mis. risalah mediasi sengketa Marga Beanal) dienkripsi dengan pasangan $(K, \text{nonce})$ yang sama, maka keduanya di-XOR dengan *keystream* $KS$ yang identik:
     $$C_1 \oplus C_2 = (P_1 \oplus KS) \oplus (P_2 \oplus KS) = P_1 \oplus P_2$$
   - Kunci $K$ hilang sepenuhnya dari persamaan! Karena amplop JSON kanonis TanahKita memiliki struktur awalan yang terprediksi (`{"claim":{"action":"PENDAFTARAN_KLAIM","catatan_batas":...`), penyerang cukup melakukan XOR antara $C_1 \oplus C_2$ dengan bagian *known-plaintext* untuk **membaca isi koordinat keramat dan dokumen sengketa marga lain tanpa mengetahui kunci $K$**.

2. **Kehancuran Autentikasi & Pemalsuan Arsip (*Forbidden Attack* pada Polinomial GHASH — Joux 2006):**
   - Tag autentikasi GCM dihitung menggunakan fungsi evaluasi polinomial $\text{GHASH}_H(A, C)$ di atas medan hingga $\text{GF}(2^{128})$, di mana kunci sub-hash $H = E_K(0^{128})$ bersifat tetap untuk kunci $K$ yang sama, kemudian di-XOR dengan masker $S = E_K(\text{nonce} \parallel 0^{31}1)$.
   - Apabila dua paket $(C_1, T_1)$ dan $(C_2, T_2)$ memakai nonce yang sama, masker $S$ mereka sama persis. Saat penyerang menghitung $T_1 \oplus T_2$, masker $S$ saling menghilangkan dan menyisakan persamaan polinomial berderajat rendah atas variabel tunggal $H$ di $\text{GF}(2^{128})$.
   - Dengan mencari akar polinomial tersebut, penyerang **memperoleh kunci sub-hash $H$** (sebagaimana diperingatkan dalam **NIST SP 800-38D Lampiran A**). Setelah $H$ bocor, pihak mafia tanah dapat **memalsukan paket arsip klaim tanah adat beserta tag GCM yang 100% valid (`InvalidTag` tidak terpicu)** untuk koordinat batas palsu pilihannya sendiri!
   - **Cara Pencegahan di TanahKita:** Nonce wajib dibangkitkan di dalam fungsi `encrypt_bytes_aead` menggunakan `os.urandom(12)` setiap kali dipanggil (tidak pernah diterima dari parameter luar/konstanta), diuji otomatis pada `test_03_nonce_uniqueness_across_encryptions`, dan kunci induk dirotasi melalui `rotate_master_key()` jauh sebelum batas aman NIST SP 800-38D ($2^{32}$ enkripsi per kunci).

### B. Keterbatasan Saat Ini (`K2`) & Peta Jalan Menuju Tugas 3
- **Keterbatasan `K1` dari Tugas 1 Kini Tertutup:** Manipulasi riwayat klaim oleh orang dalam tanpa kunci yang pada `v0.1` lolos saat rantai SHA-256 dihitung ulang, kini **ditolak sepenuhnya oleh `HMAC-SHA-256`** (dibuktikan pada `test_08_negative_insider_threat_k1_closed_and_no_side_effects`).
- **Keterbatasan Baru `K2` pada `v0.2` (Kunci Simetris Bersama / *Shared Key*):**
  Karena `HMAC-SHA-256` menggunakan kunci simetris yang dipegang oleh server aplikasi, pihak yang memiliki akses ke kunci HMAC server masih dapat mengubah isi blok riwayat dan menandatangani ulang tag HMAC yang sah (didokumentasikan secara jujur melalui pengujian `@pytest.mark.xfail(strict=True)` pada `test_12_limitation_k2_shared_key_holder_forgery_xfail`). Dengan kata lain, MAC menjamin **integritas dan autentikasi asal**, tetapi **belum memberikan sifat nirsangkal (*non-repudiation*)**.
- **Solusi pada Tugas 3:** Menambahkan **Tanda Tangan Digital Asimetris (`Ed25519`)** dan **Enkripsi Hibrida (`X25519 + HKDF-SHA256 + AES-256-GCM`)** pada rilis **`v0.3`** di bawah ini.

---

## 5. Tugas 3 (`v0.3`): Alur Data Hibrida, Tabel Peran Kunci, & Verifikasi Keaslian Kunci Publik (Rubrik A1 & A2)

### A. Diagram Alur Data Terintegrasi (`T1` + `T2` + `T3`)
Setiap pengesahan dan pengiriman arsip batas ulayat menghubungkan ketiga tahap produk **TanahKita**:

```mermaid
flowchart LR
    T1["Tugas 1 (hasher.py)\nSHA-256 Dokumen Bukti"] --> ENV
    VAL["Tugas 2 (validator.py)\nAllowlist + Kanonis NFC"] --> ENV
    REC["X25519 Publik Penerima\n(Verifikator BPN/Adat)"] --> ECDH["X25519 Ephemeral\nDiffie-Hellman (RFC 7748)"]
    EPH["X25519 Ephemeral Baru\nPer Pengiriman"] --> ECDH
    ECDH --> HKDF["HKDF-SHA256 (RFC 5869)\nTurunkan CEK 256-bit"]
    AAD["AAD Kanonis v0.3\n(claim_id|marga|lokasi|signer|recipient)"] --> HKDF
    ENV["Amplop JSON Kanonis"] --> AEAD["Tugas 2 (aead_archive.py)\nAES-256-GCM"]
    HKDF -->|"CEK Sekali Pakai"| AEAD
    AAD --> AEAD
    AEAD -->|"nonce || ciphertext || tag"| SIGN["Ed25519 (RFC 8032 / FIPS 186-5)\nKunci Privat Tetua Adat"]
    SIGN -->|"Amplop Bertanda Tangan (v0.3)"| VERIFY["Verifikator & Auditor Publik\nCek Keaslian via TrustedKeyRegistry"]
```

### B. Tabel Peran Kunci Produk TanahKita (`v0.3`)

| Nama / ID Kunci | Algoritma & Standar | Pembuat (*Creator*) | Pemegang (*Holder*) | Tujuan Kriptografis | Tempat Penyimpanan & Izin |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`ed25519-tetua-*` (Privat)** | `Ed25519` (RFC 8032 / NIST FIPS 186-5) | Perangkat Tetua Adat via `AsymmetricKeyLifecycleManager` | **Eksklusif Tetua Adat** *(server tidak memegang)* | Menandatangani amplop persetujuan batas ulayat (sifat **nirsangkal**) | Di luar repo (`keystore_dir/<key_id>.pem`), format PKCS#8 PEM, izin ketat **`0600`** |
| **`ed25519-tetua-*` (Publik)** | `Ed25519` (32 byte mentah) | Diturunkan dari kunci privat Tetua Adat | Server TanahKita, Verifikator BPN/Adat, & Auditor Publik | Memverifikasi tanda tangan digital amplop tanpa membuka ciphertext rahasia | `TrustedKeyRegistry` + sidik jari `SHA256:...` (*pinned fingerprint*) |
| **`x25519-verifikator-*` (Privat)** | `X25519` (RFC 7748) | Sistem Verifikator via `AsymmetricKeyLifecycleManager` | **Eksklusif Verifikator Adat/BPN** | Menghitung *shared secret* ECDH bersama kunci ephemeral pengirim untuk dekripsi CEK | Di luar repo (`keystore_dir/<key_id>.pem`), izin ketat **`0600`** |
| **`x25519-verifikator-*` (Publik)** | `X25519` (32 byte mentah) | Diturunkan dari kunci privat Verifikator | Pengirim & `TrustedKeyRegistry` | Menurunkan CEK sekali pakai agar hanya verifikator tujuan yang dapat membaca koordinat keramat | `TrustedKeyRegistry` + verifikasi sidik jari `SHA256:...` |
| **Kunci Ephemeral `X25519`** | `X25519` (sekali pakai) | `seal_and_sign_claim_envelope` per transaksi | Hanya hidup di memori saat penyegelan; privatnya langsung dibuang | Menjamin *forward secrecy* per pengiriman & keunikan CEK | Kunci privat tidak pernah ditulis ke disk; kunci publik 32-B dibawa pada header amplop |
| **`Master Key` & Sub-kunci `HKDF`** | `CSPRNG` + `HKDF-SHA256` + `AES-256-GCM` + `HMAC` | `key_manager.py` (Tugas 2) | Server / Layanan Arsip Internal | Autentikasi rantai riwayat `HMAC-SHA-256` & enkripsi arsip lokal `v0.2` | Di luar repo (variabel `TANAHKITA_MASTER_KEY_FILE`, izin **`0600`**) |

### C. Verifikasi Keaslian Kunci Publik (*Public-Key Authenticity*)
Kriptografi asimetris gagal bila penyerang bisa menyodorkan kunci publik palsu miliknya sendiri (*man-in-the-middle / key substitution*). Pada **TanahKita `v0.3`**:
1. Setiap kunci publik didaftarkan ke `TrustedKeyRegistry` bersama identitas pemilik (`owner_id`), peran (`role`), status siklus hidup (`ACTIVE`/`ROTATED`/`REVOKED`), dan sidik jari **`SHA256:<hex>`** atas 32 byte kunci publik mentah (`compute_public_key_fingerprint`).
2. Pemanggil `verify_public_key_authenticity()`, `seal_and_sign_claim_envelope()`, dan `verify_and_open_claim_envelope()` memeriksa kecocokan sidik jari dengan perbandingan waktu-konstan `hmac.compare_digest` (**pinned public key fingerprint**). Kunci tak terdaftar atau bersidik jari beda ditolak secara *fail-closed* dengan `UntrustedKeyError`, diverifikasi otomatis di `test_02_public_key_authenticity_fingerprint_pinning`.

---

## 6. Desain Fitur Keamanan Terintegrasi: Pengesahan & Pengiriman Arsip Nirsangkal (Rubrik B1)

1. **Masalah & Pengguna:** Pada `v0.2`, admin server yang memegang kunci simetris `HMAC-SHA-256` secara teoritis masih dapat memodifikasi marga pada riwayat dan menghitung ulang tag yang valid (`K2` — belum ada sifat nirsangkal). Selain itu, pengiriman salinan bukti koordinat keramat kepada Verifikator BPN/Adat membutuhkan kerahasiaan *end-to-end* agar admin basis data sekalipun tidak dapat membacanya.
2. **Ancaman yang Ditangani:**
   * Pemalsuan persetujuan tetua adat oleh orang dalam/admin server (`THR-02` / `RSK-01`).
   * Penyadapan isi koordinat keramat dan berita acara oleh server penyimpan atau pihak ketiga (`THR-05` / `RSK-05`).
   * Pemindahan amplop antar-marga (*context swap*) dan pemakaian ulang kunci bocor.
3. **Cara Kerja & Kombinasi Primitif:**
   * **Sidik Jari (`SHA-256`):** Memastikan berkas PDF/teks kesaksian tidak berubah 1 bit pun.
   * **Enkripsi Hibrida (`X25519` + `HKDF-SHA256` + `AES-256-GCM`):** Membungkus data tervalidasi + manifes SHA-256 dengan CEK 256-bit sekali pakai terikat `AAD` (`claim_id|marga|lokasi|signer|recipient`).
   * **Tanda Tangan Digital (`Ed25519`):** Menandatangani metadata + `ciphertext_packet_hex` secara keseluruhan (*sign-after-encrypt*). Verifikasi tanda tangan dijalankan **lebih dahulu sebelum dekripsi** (`verify_envelope_signature_only` $\rightarrow$ lalu dekripsi), sehingga auditor publik pun dapat memverifikasi keabsahan pengesahan tetua adat tanpa perlu membuka data rahasia.
4. **Asumsi Keamanan & Batas Eksplisit:**
   * Sistem berasumsi kunci privat Tetua Adat dan Verifikator tetap terisolasi di perangkat/penyimpanan luar repo berizin `0600` dan pendaftaran awal sidik jari ke `TrustedKeyRegistry` dilakukan melalui saluran tatap muka musyawarah adat/luring yang tepercaya.
   * Primitif klasik (`Ed25519`/`X25519`) tidak memberi perlindungan pasca-kuantum (*post-quantum*); jika suatu saat standar nasional mewajibkan PQC, modul `hybrid_envelope.py` dapat memperbarui komponen pertukaran kunci/tanda tangan secara modular.

---

## 7. Perbandingan Alternatif Keputusan Desain & Bukti Pengukuran Nyata (Rubrik B2)

### A. Pemilihan Algoritma Tanda Tangan Digital & Pertukaran Kunci

| Aspek Keputusan | Pilihan TanahKita (`v0.3`) | Alternatif 1 | Alternatif 2 | Alasan Pemilihan & Kriteria |
| :--- | :--- | :--- | :--- | :--- |
| **Tanda Tangan Digital** | **`Ed25519` (RFC 8032 / FIPS 186-5)** | `ECDSA P-256 (SHA-256)` | `RSA-PSS-2048 (SHA-256)` | 1) **Deterministik tanpa risiko RNG nonce:** `Ed25519` menurunkan nonce dari hash internal sehingga kebal terhadap kebocoran kunci privat akibat RNG lemah (tidak seperti ECDSA yang kunci privatnya bocor jika nonce `k` berulang).<br>2) **Ukuran ringkas & cepat:** Kunci publik `32 B` dan tanda tangan `64 B` jauh lebih hemat daripada `RSA-2048` (`256 B`), cocok untuk perangkat seluler warga di Mimika. |
| **Enkripsi Asimetris / Pertukaran Kunci** | **`X25519` Ephemeral + `HKDF-SHA256` + `AES-256-GCM`** | `RSA-OAEP-2048` + `AES-256-GCM` | `HMAC-SHA-256` + `AES-256-GCM` Simetris (`v0.2`) | 1) **Forward Secrecy per pengiriman:** `X25519` ephemeral menghasilkan kunci sesi unik tiap transaksi tanpa mengekspos kunci statis untuk enkripsi berulang.<br>2) **Dekripsi jauh lebih cepat & modern:** Tidak rentan jebakan *padding* dan panjang pesan `RSA-OAEP`; menutup kelemahan kunci bersama `HMAC` (`K2`). |

### B. Bukti Pengukuran Nyata di Mesin Lokal (MacBook Air M4, `pyca/cryptography`, rata-rata 100 iterasi)

| Algoritma / Alur | Latensi Operasi 1 | Latensi Operasi 2 | Ukuran Kunci Publik / Tanda Tangan / Paket |
| :--- | :---: | :---: | :---: |
| **`Ed25519` (Dipilih)** | Sign: **`0.015 ms`** | Verify: **`0.035 ms`** | Kunci publik `32 B`, Signature **`64 B`** |
| `ECDSA P-256` (Alternatif) | Sign: `0.040 ms` | Verify: `0.034 ms` | Kunci publik `65 B` (uncompressed), Signature `70 B` (DER) |
| `RSA-PSS-2048` (Alternatif) | Sign: `0.331 ms` *(22x lebih lambat)* | Verify: `0.013 ms` | Kunci `256 B`, Signature **`256 B`** *(4x lebih besar)* |
| **`X25519 + HKDF-SHA256` (Dipilih)** | Keygen + Exchange: **`0.036 ms`** | — | Ephemeral public key **`32 B`** |
| `RSA-OAEP-2048` (Alternatif) | Wrap: `0.011 ms` | Unwrap/Decrypt: `0.322 ms` *(~9x lebih lambat)* | Wrapped CEK **`256 B`** *(8x lebih besar)* |

### C. Konsekuensi Keputusan & Pemicu Evaluasi Ulang (*Re-evaluation Triggers*)
* **Konsekuensi:** Aplikasi harus mengelola `TrustedKeyRegistry`, pemeriksaan sidik jari saat pendaftaran kunci baru, serta prosedur rotasi/pencabutan kunci bila perangkat tetua adat hilang. Format berkas kunci saat ini memakai PKCS#8 PEM tanpa *passphrase* di folder berizin `0600` (untuk otomatisasi pengujian & layanan); untuk produksi jangka panjang dapat ditingkatkan menjadi *passphrase-protected PEM* atau modul KMS/HSM perangkat keras.
* **Pemicu Evaluasi Ulang:**
  1. Kebijakan pemerintah/BPN mewajibkan sertifikat X.509 dari *Certificate Authority* nasional resmi (menggantikan *fingerprint pinning* lokal menjadi rantai sertifikat X.509).
  2. Kebutuhan transisi **Post-Quantum Cryptography (PQC)** standar NIST (`ML-KEM` / `ML-DSA`) untuk arsip tanah adat dengan masa kerahasiaan $> 15$ tahun.
  3. Penambahan kebutuhan otorisasi ganda (*2-of-3 multisignature*) dari beberapa tetua marga sebelum klaim sah.

---

## 8. Siklus Hidup Kunci & Penanganan Kunci Bocor (*Key Compromise*) (Rubrik B3)

Modul [`Kriptografi/src/asymmetric_keys.py`](src/asymmetric_keys.py) mengimplementasikan seluruh 5 fase siklus hidup kunci secara teruji (`test_09` s.d. `test_11`):

| Fase Siklus Hidup | Implementasi Teknis di `AsymmetricKeyLifecycleManager` | Perilaku Keamanan (*Fail-Closed*) |
| :--- | :--- | :--- |
| **1. Pembangkitan (*Generation*)** | `generate_ed25519_keypair()` & `generate_x25519_keypair()` | Memakai CSPRNG sistem operasi via `pyca/cryptography`; otomatis menghitung sidik jari `SHA256:...` dan mendaftarkan kunci ke `TrustedKeyRegistry` berstatus `ACTIVE`. |
| **2. Penyimpanan (*Storage*)** | `_save_private_key_pem()` & `__init__()` | Menolak konstruksi jika `keystore_dir` berada di dalam repositori (`KeyStorageError`); mengunci folder `0700` dan berkas `.pem` `0600`, serta menolak memuat kunci bila izin diubah ke `0644`. |
| **3. Rotasi (*Rotation*)** | `rotate_signing_key(old_key_id, new_key_id)` | Menandai kunci lama menjadi `ROTATED` (tetap dapat **memverifikasi** arsip historis, **ditolak** bila dipakai menandatangani arsip baru) lalu menerbitkan pasangan kunci baru berstatus `ACTIVE`. |
| **4. Pencabutan (*Revocation*)** | `registry.revoke_key(key_id, reason)` | Menandai kunci sebagai `REVOKED` beserta stempel waktu UTC & alasan; seluruh operasi tanda tangan, enkripsi, maupun verifikasi historis terhadap kunci ini langsung melempar `KeyRevokedError`. |
| **5. Pemusnahan (*Destruction*)** | `destroy_private_key(key_id)` | Menimpa isi berkas `.pem` dengan byte acak (`secrets.token_bytes`) lalu nol (`\x00`), mem-flush ke disk, baru menghapus berkas (`unlink()`). |
| **Prosedur Darurat Kunci Bocor** | `handle_key_compromise(compromised_id, replacement_id)` | Menjalankan secara berurutan: **(1) `revoke_key` $\rightarrow$ (2) `destroy_private_key` $\rightarrow$ (3) pembangkitan kunci pengganti `ACTIVE`** dengan algoritma, pemilik, dan peran yang sama (`test_11`). |
