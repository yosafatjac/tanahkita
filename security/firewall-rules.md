# Aturan Firewall, Segmentasi Jaringan Compose, & Keamanan Transport TLS — TanahKita (`sec-0.3`)

* **Produk:** TanahKita — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua
* **Mahasiswa:** Yosafat Jacobus (`105224016`)
* **Mata Kuliah:** Keamanan Komputasi dan Siber (`CS5-2026`) — Tugas 3 (`sec-0.3`)
* **Bukti Terkait:** [`scan-before.txt`](scan-before.txt), [`scan-after.txt`](scan-after.txt), [`tls-check.txt`](tls-check.txt), [`config/Caddyfile`](config/Caddyfile), [`../compose.yaml`](../compose.yaml)

---

## 1. Kebijakan Firewall Host (`ufw` — Default Deny Incoming)

Pada lingkungan host server Ubuntu 24.04 (yang sebelumnya telah diperkeras pada `sec-0.2`), firewall dikonfigurasi dengan prinsip **tolak semua lalu lintas masuk secara bawaan (*default deny incoming*)** dan hanya membuka layanan yang dibutuhkan secara ketat:

```bash
# 1. Kebijakan dasar default-deny
sudo ufw default deny incoming
sudo ufw default allow outgoing

# 2. Hanya izinkan SSH dengan rate-limiting & HTTPS melalui reverse proxy
sudo ufw limit 22/tcp comment 'SSH Ed25519 terbatas laju'
sudo ufw allow 443/tcp comment 'HTTPS TLS 1.2/1.3 Caddy Reverse Proxy'

# 3. Blokir eksplisit akses langsung ke port aplikasi & database dari luar
sudo ufw deny 3000/tcp comment 'Blokir akses langsung Next.js tanpa TLS'
sudo ufw deny 5432/tcp comment 'Blokir akses langsung PostgreSQL 18 (RSK-01)'

sudo ufw --force enable
sudo ufw status verbose
```

### Tabel Ringkasan Aturan Efektif `ufw`
| Port / Protokol | Arah & Sumber | Tindakan | Alasan Keamanan (`risk-register.md`) |
| :--- | :--- | :---: | :--- |
| **`22/tcp`** | `ALLOW IN (LIMIT)` | Terbatas | Akses administratif `deploy` khusus kunci Ed25519 (`00-hardening.conf`), ditahan anti-brute-force (`RSK-02`). |
| **`443/tcp` (`8443/tcp` dev)** | `ALLOW IN` | Diizinkan | Satu-satunya pintu masuk HTTPS terenkripsi TLS 1.2/1.3 + HSTS ke proxy Caddy (`RSK-05`). |
| **`3000/tcp` (Next.js)** | `DENY IN` | **Ditutup** | Mencegah bypass reverse proxy, HSTS, dan rate limiting aplikasi (`RSK-03`, `RSK-05`). |
| **`5432/tcp` (PostgreSQL 18)** | `DENY IN` | **Ditutup** | Mencegah koneksi langsung ke database klaim tanah dari jaringan eksternal (`RSK-01`). |
| **Semua port lain** | `*` | **`DENY (default)`** | Menutup permukaan serangan layanan tidak terpakai. |

---

## 2. Segmentasi Jaringan Kontainer (`compose.yaml`) & Pencegahan Bypass Docker-UFW

Pada [`../compose.yaml`](../compose.yaml), Docker secara bawaan dapat memodifikasi aturan `iptables` dan melewati `ufw` bila port dipetakan ke `0.0.0.0`. Untuk mencegah hal tersebut secara struktural:

1. **Dua Zona Jaringan Terpisah:**
   * **`tanahkita_edge`:** Hanya menghubungkan `proxy` (Caddy) dan `app` (Next.js).
   * **`tanahkita_internal` (`internal: true`):** Jaringan backend tertutup tanpa rute keluar/internet; menghubungkan `app` dan `db` (PostgreSQL 18). `db` **tidak** tergabung ke `tanahkita_edge`.
2. **Pengikatan Port Ketat:**
   * Baik `app` (`3000`) maupun `db` (`5432`) **tidak memiliki blok `ports:`** sama sekali pada `compose.yaml`.
   * Hanya layanan `proxy` yang dipublikasikan secara eksplisit ke loopback **`127.0.0.1:8443:8443`**, bukan `0.0.0.0`.

```mermaid
flowchart LR
    CLIENT["Klien / Warga (Peramban)"] -->|"HTTPS TLS 1.2/1.3 + HSTS (:8443)"| PROXY["proxy (Caddy 2.9 Alpine)\ntanahkita_edge"]
    PROXY -->|"HTTP Internal (app:3000)"| APP["app (Next.js 16 Non-Root)\ntanahkita_edge + tanahkita_internal"]
    APP -->|"SQL Internal (db:5432)\ninternal: true"| DB["db (PostgreSQL 18 Non-Root)\ntanahkita_internal SAJA"]
```

---

## 3. Perbandingan Pemindaian Port (`scan-before.txt` vs `scan-after.txt`)

Pengujian nyata dilakukan di mesin lokal menggunakan **`nmap 7.99`**:

| Kondisi Uji | Berkas Bukti | Port `5432` (PostgreSQL) | Port `3000` (Next.js) | Port `8443` (Caddy TLS) | Kesimpulan |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Sebelum Isolasi** (`127.0.0.1`) | [`scan-before.txt`](scan-before.txt) | **`open` (`postgresql`)** | `closed` | `closed` | Database terdengar langsung oleh proses lokal tanpa proxy TLS. |
| **Sesudah Isolasi — Antarmuka Eksternal (`192.168.1.120`)** | [`scan-after.txt`](scan-after.txt) | **`closed`** | **`closed`** | `open` *(khusus bila binding proxy aktif)* | Port `3000` dan `5432` tidak terekspos pada antarmuka jaringan eksternal (`en0`). |
| **Sesudah Isolasi — Loopback Proxy (`127.0.0.1`)** | [`scan-after.txt`](scan-after.txt) | Tidak dipublikasikan | **`closed`** | **`open` (`https-alt`)** | Lalu lintas aplikasi hanya masuk lewat proxy edge terenkripsi `:8443`. |

---

## 4. Verifikasi Protokol TLS 1.2/1.3 & Header Keamanan (`tls-check.txt`)

Konfigurasi [`config/Caddyfile`](config/Caddyfile) diverifikasi langsung menggunakan `openssl s_client` dan `curl -skI` (`tls-check.txt`):
* **TLS 1.3 (`-tls1_3`):** **SUKSES** — `Protocol: TLSv1.3`, `Cipher: AEAD-CHACHA20-POLY1305-SHA256`.
* **TLS 1.2 (`-tls1_2`):** **SUKSES** — `Protocol: TLSv1.2`, `Cipher: ECDHE-RSA-CHACHA20-POLY1305` (*Perfect Forward Secrecy*).
* **TLS 1.1 (`-tls1_1`):** **DITOLAK** — `tlsv1 alert protocol version (SSL alert number 70)` karena protokol usang dinonaktifkan.
* **Header Keamanan HTTP Aktif (`HTTP/2 200`):**
  * `strict-transport-security: max-age=31536000; includeSubDomains; preload`
  * `x-content-type-options: nosniff`
  * `x-frame-options: DENY`
  * `referrer-policy: strict-origin-when-cross-origin`
  * Header `Server` disembunyikan (`-Server`).
