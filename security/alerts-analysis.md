# Logging Terpusat, Aturan Deteksi, & Analisis Peringatan (*Alerts Analysis*) — TanahKita (`sec-0.3`)

* **Produk:** TanahKita — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua
* **Mahasiswa:** Yosafat Jacobus (`105224016`)
* **Mata Kuliah:** Keamanan Komputasi dan Siber (`CS5-2026`) — Tugas 3 (`sec-0.3`)
* **Berkas Terkait:** [`detection/rules.yaml`](detection/rules.yaml), [`detection/detector.py`](detection/detector.py), [`detection/simulate_attacks.py`](detection/simulate_attacks.py)

---

## 1. Arsitektur *Centralized Security Logging* & Sinkronisasi Waktu UTC

Untuk memenuhi kebutuhan korelasi insiden lintas lapisan pada [`../compose.yaml`](../compose.yaml), seluruh komponen menyelaraskan stempel waktu ke **UTC ISO-8601** (`TZ: UTC`, NTP host tersinkron — diperiksa `2026-12-17T18:45:39Z`) dan memancarkan log JSON satu baris tanpa nilai rahasia:

1. **Log Aplikasi Web (`tanahkita-web`):** Modul [`src/lib/log-keamanan.ts`](../Pengembangan%20Aplikasi%20Web/src/lib/log-keamanan.ts) mencatat `akses_ditolak`, `login_gagal`, `daftar_gagal`, dan `pencarian_mencurigakan` dalam JSON satu baris (dengan penyensoran kunci sensitif menjadi `"[REDACTED]"`). Mendukung pengaliran ke berkas terpusat lewat `TANAHKITA_SECURITY_LOG_FILE`.
2. **Log Edge Proxy (`caddy`):** [`config/Caddyfile`](config/Caddyfile) memancarkan log akses JSON (`time_format iso8601`) untuk setiap permintaan HTTPS beserta IP sumber dan status HTTP.
3. **Log Sistem & Kontainer (`compose.yaml`):** Seluruh layanan menyetel `TZ: UTC` sehingga korelasi waktu antara kegagalan autentikasi aplikasi, penolakan IDOR, dan trafik proxy terjadi tanpa selisih zona waktu.

---

## 2. Daftar Empat Aturan Deteksi ([`detection/rules.yaml`](detection/rules.yaml))

| ID Aturan | Keparahan | Kondisi Pemicu (Pasca-Tuning) | Jendela Waktu | Playbook Rujukan |
| :---: | :---: | :--- | :---: | :--- |
| **`DET-001`** | `HIGH` | `event == "login_gagal"` berulang $\ge 5$ kali dari `source_ip` yang sama | `60 detik` | [`ir-01-compromised-account-idor.md`](playbooks/ir-01-compromised-account-idor.md) |
| **`DET-002`** | `HIGH` | `event == "akses_ditolak"` pada `POST/PATCH/DELETE /api/v1/item*` $\ge 3$ kali oleh aktor/IP yang sama | `120 detik` | [`ir-01-compromised-account-idor.md`](playbooks/ir-01-compromised-account-idor.md) |
| **`DET-003`** | `CRITICAL` | `event == "pencarian_mencurigakan"` cocok dengan pola SQLi/XSS (`' OR 1=1`, `union select`, `<script`, `onerror=`) | Real-time (`1x`) | [`ir-02-db-tampering-ransomware-recovery.md`](playbooks/ir-02-db-tampering-ransomware-recovery.md) |
| **`DET-004`** | `MEDIUM` | `event == "akses_ditolak"` pada `GET /api/v1/pengguna` (`alasan == "izin_ditolak"`) $\ge 2$ kali | `300 detik` | [`ir-01-compromised-account-idor.md`](playbooks/ir-01-compromised-account-idor.md) |

---

## 3. Hasil Simulasi Live & Pemilahan *True Positive* vs *False Positive*

Menjalankan skrip simulasi [`detection/simulate_attacks.py`](detection/simulate_attacks.py) (`17` entri log sintetis UTC) membandingkan keluaran detektor sebelum dan sesudah penyetelan (*tuning*):

### A. Tabel Analisis Alert Sebelum vs Sesudah Tuning

| No | Rule ID | Aktor / IP Sumber | Bukti Log (*Timestamps* & Muatan) | Klasifikasi | Status Sebelum Tuning (`--raw-mode`) | Status Sesudah Tuning (`default`) |
| :-: | :---: | :--- | :--- | :---: | :---: | :---: |
| **1** | `DET-001` | `203.0.113.15` *(warga sah)* | `01:00:05Z` & `01:00:18Z` — 2 kali `login_gagal` (`kredensial_tidak_valid`, jeda 13 detik) | **False Positive** *(salah ketik wajar)* | **Memicu Alert** (`threshold=2`) | **Diredam** (`threshold=5`) |
| **2** | `DET-003` | `203.0.113.15` *(warga sah)* | `01:00:30Z` — `GET /api/v1/item?q=Batas -- Sungai Iwaka` | **False Positive** *(tanda `--` pada teks batas alami)* | **Memicu Alert CRITICAL** | **Diredam** *(regex khusus kata kunci SQLi/XSS)* |
| **3** | `DET-001` | `198.51.100.24` *(penyerang)* | `01:01:00Z` s.d. `01:01:15Z` — **6x `login_gagal`** berjarak 3 detik | **True Positive** *(brute-force)* | Memicu Alert | **Memicu Alert HIGH** (`Count=5`) |
| **4** | `DET-002` | `u-penyerang-01@198.51.100.77` | `01:02:00Z` s.d. `01:02:30Z` — **4x `akses_ditolak`** `PATCH /api/v1/item/{1..4}` | **True Positive** *(enumerasi IDOR)* | Memicu Alert | **Memicu Alert HIGH** (`Count=3`) |
| **5** | `DET-003` | `198.51.100.88` *(penyerang)* | `01:03:10Z` — `pola_ringkas: "%' OR 1=1-- "` pada `GET /api/v1/item` | **True Positive** *(SQLi probing)* | Memicu Alert | **Memicu Alert CRITICAL** (`Count=1`) |
| **6** | `DET-003` | `198.51.100.88` *(penyerang)* | `01:03:30Z` — `pola_ringkas: "<img src=x onerror=alert(1)>"` | **True Positive** *(XSS probing)* | Memicu Alert | **Memicu Alert CRITICAL** (`Count=1`) |
| **7** | `DET-004` | `u-penyerang-01@198.51.100.77` | `01:04:00Z` & `01:04:12Z` — **2x `403`** pada `GET /api/v1/pengguna` | **True Positive** *(eskalasi hak)* | Memicu Alert | **Memicu Alert MEDIUM** (`Count=2`) |

### B. Ringkasan Dampak *Rule Tuning*
* **Sebelum Tuning (`--raw-mode`):** `7` alert muncul — **`2` di antaranya False Positive (`28.6%` noise)** yang berisiko menyebabkan *alert fatigue* bagi operator adat/admin.
* **Sesudah Tuning (`detector.py` default):** **`5` True Positive terdeteksi 100% dan `0` False Positive (`0%` noise)** dengan menaikkan ambang `DET-001` dari `2` ke `5` dalam 60 detik, `DET-002` ke `3` dalam 120 detik, serta memperketat pola `DET-003` agar teks tanda pisah ganda (`--`) biasa tidak dianggap SQL Injection tanpa operator logika SQLi (`OR 1=1`, `UNION SELECT`, `DROP TABLE`) atau tag XSS.
