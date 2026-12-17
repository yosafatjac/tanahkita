# Klasifikasi Data & Matriks Perlindungan — TanahKita (`sec-0.3`)

* **Produk:** TanahKita (Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua — Kabupaten Mimika)
* **Mahasiswa:** Yosafat Jacobus (`105224016`)
* **Mata Kuliah:** Keamanan Komputasi dan Siber (`CS5-2026`) — Tugas 3 (`sec-0.3`)

---

## 1. Skema Empat Kelas Data

Seluruh aset data dalam produk **TanahKita** diklasifikasikan ke dalam empat tingkat sensitivitas berdasarkan dampak kebocoran terhadap keselamatan komunitas adat, integritas hukum pembuktian, dan keamanan sistem:

| Kelas | Definisi & Kriteria Dampak | Contoh Aset Data pada TanahKita | Kontrol Perlindungan Wajib |
| :---: | :--- | :--- | :--- |
| **1. Publik** | Data terbuka yang memang ditujukan untuk transparansi publik & pencarian katalog wilayah adat. | • Katalog publik (`Item`: judul, kategori, distrik, luas hektar, status `tersedia`)<br>• Ulasan kesaksian publik (`Ulasan`)<br>• Sidik jari `SHA-256` bukti publik & cuaca Open-Meteo | • Disajikan lewat `HTTPS` (TLS 1.2/1.3 + HSTS).<br>• Sanitasi/escaping JSX (`A05`) & kueri terparameterisasi Prisma.<br>• Integritas dapat diverifikasi via `SHA-256`. |
| **2. Internal** | Data operasional sistem yang tidak untuk dipublikasikan bebas tetapi dampaknya moderat bila dilihat pihak luar terbatas. | • Daftar akun DTO minimal (`GET /api/v1/pengguna`: `id`, `name`, `email`, `role`)<br>• Log akses HTTP & log keamanan JSON (`log-keamanan.ts`)<br>• Inventaris SBOM (`sbom.cdx.json`) & laporan audit | • Dilindungi RBAC `ADMIN` (`401`/`403`).<br>• Redaksi otomatis nilai sensitif di log (`[REDACTED]`).<br>• Akses terbatas pengelola & retensi log terpusat 90 hari. |
| **3. Terbatas (*Konfidensial*)** | Data sensitif marga/individu yang berpotensi memicu konflik sengketa lapangan atau penyalahgunaan akun bila bocor. | • Koordinat batu keramat, berita acara mediasi adat, & draf arsip privat<br>• Berkas cadangan basis data (`pg_dump`)<br>• Riwayat sesi pengguna & identitas email di tabel `user`/`session`/`account` | • Enkripsi at-rest **AEAD `AES-256-GCM`** + AAD & **Hibrida `X25519 + HKDF-SHA256`**.<br>• Kontrol kepemilikan anti-IDOR `cakupanItem(p)` (`404`).<br>• Backup disimpan di luar host DB dengan checksum SHA-256 & izin `0600`. |
| **4. Sangat Rahasia (*Restricted / Crown Jewels*)** | Kredensial & kunci kriptografis; kebocoran menyebabkan penyamaran total, pembobolan arsip, atau pengambilalihan server. | • Hash kata sandi (`scrypt` Better Auth & `Argon2id`)<br>• Token sesi cookie `better-auth.session_token`<br>• `DATABASE_URL`, `BETTER_AUTH_SECRET`<br>• Master key 256-bit & **kunci privat `Ed25519` / `X25519`** | • **Dilarang keras** masuk Git (`gitleaks` + `.gitignore`).<br>• Disimpan di luar repo (`.env`, `.pem`) dengan izin POSIX **`0600`**.<br>• Cookie `HttpOnly`, `SameSite=Lax`, `Secure`.<br>• Hash lambat + salt unik; kunci privat wajib rotasi/revoke/destroy bila bocor. |

---

## 2. Siklus Hidup Perlindungan (*Storage*, *Transit*, *Retention*, & *Disposal*)

| Aset Data | Saat Transit (*In Transit*) | Saat Disimpan (*At Rest*) | Retensi & Pemusnahan (*Disposal*) |
| :--- | :--- | :--- | :--- |
| **Kredensial & Sesi Web** | TLS 1.2/1.3 strict + HSTS via reverse proxy Caddy (`:8443` / `:443`). | Password di-hash `scrypt`/`Argon2id`; cookie hanya dikirim sebagai token acak `HttpOnly`. | Sesi berakhir otomatis (7 hari) atau dicabut instan (`DELETE` tabel `session` saat keluar / insiden). |
| **Arsip Koordinat Keramat** | TLS 1.2/1.3 + amplop hibrida `X25519 + AES-256-GCM + Ed25519`. | Ciphertext + tag GCM + signature di luar plaintext; kunci privat disimpan di luar repo `0600`. | Bila kunci dirotasi: status `ROTATED` hanya untuk verifikasi historis; bila kompromi: `REVOKED` + `destroy_private_key()` (timpa acak + nol + unlink). |
| **Database & Backup PostgreSQL 18** | Koneksi hanya lewat `tanahkita_internal` (`internal: true`, tidak terbuka ke host/internet). | Volume `pgdata` tidak diekspos port publik; arsip dump `chmod 600` + diverifikasi SHA-256. | Retensi harian 7 hari, mingguan 4 minggu; backup kedaluwarsa dihapus aman setelah checksum arsip baru lulus uji restore. |
| **Log Aplikasi & Proxy** | Aliran terpusat stdout/JSONL berwaktu UTC tersinkron NTP. | Tanpa kata sandi/token (`[REDACTED]` otomatis oleh `bersihkanDetail`). | Retensi log deteksi aktif 90 hari; rotasi log berkala agar disk tidak penuh (`RSK-04`). |
