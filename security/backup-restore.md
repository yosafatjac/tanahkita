# Kebijakan Backup, Jadwal, Penyimpanan Salinan, & Bukti Uji Pemulihan (*Restore*) — TanahKita (`sec-0.3`)

* **Produk:** TanahKita — Sistem Pencatatan dan Pembuktian Penguasaan Tanah Adat Papua
* **Mahasiswa:** Yosafat Jacobus (`105224016`)
* **Mata Kuliah:** Keamanan Komputasi dan Siber (`CS5-2026`) — Tugas 3 (`sec-0.3`)
* **Skrip Pengujian Otomatis:** [`scripts/backup-restore-test.sh`](scripts/backup-restore-test.sh)

---

## 1. Jadwal Backup, Lokasi Salinan (Prinsip 3-2-1), & Retensi

| Parameter | Ketentuan Operasional TanahKita |
| :--- | :--- |
| **Sumber Data Kritis** | Basis data PostgreSQL 18 (`produk`, mencakup tabel `Item`, `Ulasan`, `user`, `session`, `account`, `verification`) + arsip bukti kriptografis. |
| **Jadwal Backup Otomatis** | • **Harian (02:00 WITA / 17:00 UTC):** Dump logis terkompresi (`pg_dump -Fc`) beserta hash integritas `SHA-256`.<br>• **Pra-Migrasi / Pra-Rilis:** Backup manual wajib sebelum `prisma migrate deploy` atau peningkatan versi skema. |
| **Lokasi Salinan Terpisah (*Off-Host Copy*)** | • **Salinan Primer Lokal:** `/var/backups/tanahkita/postgres/` (di luar volume kontainer `pgdata`, izin folder `0700`, berkas `chmod 600`).<br>• **Salinan Sekunder Terenkripsi (*Off-Site / Eksternal*):** SSD terenkripsi / penyimpanan cadangan terpisah (tidak di-host dalam mesin database yang sama, dan **tidak pernah** diunggah ke Git) dengan pembungkusan kunci terpisah. |
| **Retensi** | `7` backup harian terakhir + `4` backup mingguan terakhir + `1` salinan arsip bulanan sebelum penghapusan terverifikasi. |
| **Target Pemulihan (`bcp.md`)** | • **RTO (*Recovery Time Objective*):** $\le 30\text{ menit}$ untuk pemulihan layanan & database penuh.<br>• **RPO (*Recovery Point Objective*):** $\le 24\text{ jam}$ (basis backup harian) / $\le 15\text{ menit}$ apabila WAL archiving lokal diaktifkan. |

---

## 2. Bukti Uji Backup & Restore Nyata ke PostgreSQL 18 (`2026-12-18`)

Pengujian nyata dijalankan langsung terhadap basis data PostgreSQL 18 `produk` pada `localhost:5432` dengan memulihkan arsip dump ke basis data verifikasi baru terpisah (`tanahkita_restore_uji`) melalui [`scripts/backup-restore-test.sh`](scripts/backup-restore-test.sh), kemudian menghapus DB uji agar lingkungan tetap bersih:

```text
$ ./security/scripts/backup-restore-test.sh
=== Uji Backup & Restore PostgreSQL 18 (produk -> tanahkita_restore_uji) ===
Waktu mulai (UTC): 2026-12-17T18:45:20Z
Berkas dump  : 17743 byte
SHA-256 dump : 059b662e7d68bb0a2f11f8be2e502aa1cd7d44a17593c2aeeb762423b14c02a2
Waktu restore: 0.414 detik
Tabel "Item": sumber=6 | restored=6
Tabel "Ulasan": sumber=6 | restored=6
Tabel "user": sumber=4 | restored=4
[OK] Uji restore berhasil 100% dan DB sementara tanahkita_restore_uji dibersihkan otomatis.
```

### Ringkasan Hasil Pengujian & Evaluasi RTO/RPO
| Metrik Verifikasi | Hasil Terukur | Target | Status |
| :--- | :---: | :---: | :---: |
| **Ukuran Berkas Dump (`pg_dump -Fc`)** | `17.743 byte` | Terkompresi & `chmod 600` | **LULUS** |
| **Checksum Integritas (`SHA-256`)** | `059b662e...4c02a2` | Diverifikasi sebelum restore | **LULUS** |
| **Waktu Pemulihan (`pg_restore`)** | **`0.414 detik`** | RTO $\le 30\text{ menit}$ (`1.800 detik`) | **JAUH DI BAWAH TARGET** |
| **Paritas Baris Data (`Item`, `Ulasan`, `user`)** | `6 / 6`, `6 / 6`, `4 / 4` | 100% identik tanpa kehilangan | **LULUS** |

> **Catatan Kejujuran Cakupan:** Uji restore `0.414 detik` di atas mencerminkan waktu pemulihan data PostgreSQL (`17,7 KB` data sintetis) pada mesin lokal MacBook Air M4. Pada insiden produksi nyata dengan dataset lebih besar, penyediaan ulang kontainer/proxy, pemeriksaan kunci kriptografi, dan verifikasi pasca-pulih juga memakan waktu tambahan — seluruh urutan tersebut diukur pada gladi tabletop (`22 menit`, masih $\le 30\text{ menit}$ RTO) di [`tabletop-report.md`](tabletop-report.md).
