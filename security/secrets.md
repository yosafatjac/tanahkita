# Manajemen Nilai Rahasia (*Secrets Management*), Rotasi Kunci, & Hasil `gitleaks` — TanahKita (`sec-0.3`)

* **Produk:** TanahKita — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua
* **Mahasiswa:** Yosafat Jacobus (`105224016`)
* **Mata Kuliah:** Keamanan Komputasi dan Siber (`CS5-2026`) — Tugas 3 (`sec-0.3`)
* **Bukti Scan Riwayat Git:** [`gitleaks.json`](gitleaks.json) (`0` kebocoran dari `49` commit)

---

## 1. Inventaris Lokasi Penyimpanan *Secrets* (Zero Secrets in Repo)

Seluruh nilai rahasia **wajib berada di luar riwayat Git**. Di dalam repositori hanya disimpan templat kosong [`.env.example`](../Pengembangan%20Aplikasi%20Web/.env.example) dan jalur rujukan yang ditolak oleh [`.gitignore`](../.gitignore) serta [`.dockerignore`](../.dockerignore).

| Jenis Rahasia | Lokasi Penyimpanan Nyata | Izin / Kontrol |
| :--- | :--- | :---: |
| **`DATABASE_URL` & `POSTGRES_PASSWORD`** | `Pengembangan Aplikasi Web/.env` / `.env.local` / `.env.test` (diabaikan `.gitignore` & `.dockerignore`) | `chmod 600` |
| **`BETTER_AUTH_SECRET`** (HMAC/cookie signing Better Auth) | `Pengembangan Aplikasi Web/.env` & variabel lingkungan host/kontainer saat runtime | `chmod 600` |
| **Kunci Induk 256-bit AEAD & HMAC (`v0.2`)** | Eksternal repo lewat `TANAHKITA_MASTER_KEY_FILE` (bawaan `/Volumes/For Apple/.secrets/tanahkita_master.key`) — diperiksa paksa di `key_manager.py` agar ditolak bila di dalam pohon repo | `chmod 600`, folder `0700` |
| **Kunci Privat Asimetris `Ed25519` & `X25519` (`v0.3`)** | Direktori `keystore_dir` di luar repo (dikelola `AsymmetricKeyLifecycleManager`), format PKCS#8 PEM | `chmod 600`, folder `0700` |
| **Berkas Cookie Uji Sementara (`.lab/*.txt`)** | Diabaikan di `.gitignore` | Sementara lokal saja |

---

## 2. Prosedur Rotasi & Pencabutan (*Rotation & Compromise Handling*)

| Skenario Rotasi | Langkah Operasional & Verifikasi |
| :--- | :--- |
| **Rotasi `BETTER_AUTH_SECRET` & Sesi Web** | 1) Bangkitkan secret baru minimal 32 byte (`openssl rand -hex 32`).<br>2) Perbarui `.env` host (`chmod 600`) dan restart layanan `app`.<br>3) Untuk pemutusan paksa seluruh sesi aktif, bersihkan tabel `session` PostgreSQL. |
| **Rotasi `POSTGRES_PASSWORD`** | 1) Ubah password role `tanahkita_app` di PostgreSQL (`ALTER USER ... WITH PASSWORD '...'`).<br>2) Perbarui `DATABASE_URL` dan `POSTGRES_PASSWORD` di `.env` (`0600`) dan muat ulang kontainer `app` & `db`. |
| **Rotasi Master Key AEAD/HMAC (`v0.2`)** | Jalankan `rotate_master_key()` di [`Kriptografi/src/key_manager.py`](../Kriptografi/src/key_manager.py) (membuat kunci CSPRNG 256-bit baru berizin `0600`), lalu segel ulang arsip aktif sesuai prosedur rotasi. |
| **Rotasi / Kunci Bocor `Ed25519` & `X25519` (`v0.3`)** | • **Rotasi normal:** `rotate_signing_key()` menandai kunci lama `ROTATED` (arsip lama tetap terverifikasi) dan menerbitkan kunci baru `ACTIVE`.<br>• **Kunci bocor (*key compromise*):** `handle_key_compromise()` secara berurutan **(1) `revoke_key` (`REVOKED`) $\rightarrow$ (2) `destroy_private_key` (timpa byte acak + nol + hapus) $\rightarrow$ (3) terbitkan kunci pengganti baru**. Diverifikasi otomatis pada `test_11_lifecycle_key_compromise_revocation_destruction_replacement`. |

---

## 3. Hasil Pemindaian Riwayat Git Menggunakan `gitleaks`

Pemindaian menyeluruh atas seluruh riwayat commit repositori **TanahKita** dijalankan secara langsung menggunakan **`gitleaks v8.30.1`**:

```text
$ gitleaks detect --source . --report-format json --report-path security/gitleaks.json --verbose

    ○
    │╲
    │ ○
    ○ ░
    ░    gitleaks

1:45AM INF 49 commits scanned.
1:45AM INF scanned ~1917109 bytes (1.92 MB) in 416ms
1:45AM INF no leaks found
```

* **Hasil Berkas Laporan ([`security/gitleaks.json`](gitleaks.json)):** `[]` (**0 temuan kebocoran rahasia** di seluruh `49` commit, ~`1.92 MB` riwayat Git).
* **Log Keamanan Aplikasi (`src/lib/log-keamanan.ts`):** Selain Git, fungsi `bersihkanDetail()` menyensor kunci sensitif (`/pass|token|cookie|secret|auth|key/i`) menjadi `"[REDACTED]"` agar rahasia tidak pernah bocor ke aliran log.
