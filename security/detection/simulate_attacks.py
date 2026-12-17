#!/usr/bin/env python3
"""Skrip Simulasi Live Demo Deteksi Serangan & Tuning Alert — TanahKita (`sec-0.3`).

Dapat dijalankan langsung saat evaluasi/demo KKS:
    python3 security/detection/simulate_attacks.py

Mensimulasikan log terpusat JSONL (aplikasi + proxy UTC) yang mencakup:
- 4 Skenario Serangan Nyata (True Positive):
  1) Brute-force login (6 kegagalan dalam 15 detik dari 198.51.100.24)
  2) Enumerasi IDOR 4x pada PATCH/DELETE /api/v1/item/[id] oleh u-penyerang-01
  3) Probing SQL Injection (%' OR 1=1-- ) dan XSS (<img src=x onerror=alert(1)>)
  4) Probing hak admin 2x pada GET /api/v1/pengguna
- 2 Aktivitas Pengguna Sah (potensi False Positive sebelum tuning):
  A) Tetua adat lansia salah ketik sandi 2x (bukan brute-force)
  B) Pencarian wajar berkarakter tanda hubung ganda ("Batas -- Sungai Iwaka")
"""

from __future__ import annotations

import json
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from detector import evaluate_logs  # noqa: E402


def build_synthetic_centralized_logs() -> list[dict]:
    base = datetime(2026, 12, 18, 1, 0, 0, tzinfo=timezone.utc)
    logs: list[dict] = []

    def ts(sec: int) -> str:
        return (base + timedelta(seconds=sec)).isoformat().replace("+00:00", "Z")

    # Aktivitas Sah A (FP sebelum tuning DET-001): warga salah ketik sandi 2 kali
    for offset in (5, 18):
        logs.append(
            {
                "waktu": ts(offset),
                "layanan": "tanahkita-web",
                "sumber": "app+caddy",
                "event": "login_gagal",
                "source_ip": "203.0.113.15",
                "rute": "ACTION masuk",
                "alasan": "kredensial_tidak_valid",
                "label": "FP-kandidat: Warga sah salah ketik sandi 2x",
            }
        )

    # Aktivitas Sah B (FP sebelum tuning DET-003): pencarian batas berkarakter '--' wajar
    logs.append(
        {
            "waktu": ts(30),
            "layanan": "tanahkita-web",
            "sumber": "app+caddy",
            "event": "pencarian_mencurigakan",
            "source_ip": "203.0.113.15",
            "rute": "GET /api/v1/item",
            "pola_ringkas": "Batas -- Sungai Iwaka",
            "label": "FP-kandidat: Pencarian tanda '--' wajar tanpa kata kunci SQLi",
        }
    )

    # Skenario Serangan 1 (TP DET-001): Brute-force 6x berturut-turut dalam 15 detik
    for i in range(6):
        logs.append(
            {
                "waktu": ts(60 + i * 3),
                "layanan": "tanahkita-web",
                "sumber": "app+caddy",
                "event": "login_gagal",
                "source_ip": "198.51.100.24",
                "rute": "ACTION masuk",
                "alasan": "kredensial_tidak_valid",
                "label": "TP: Brute-force login otomatis (6x / 15 detik)",
            }
        )

    # Skenario Serangan 2 (TP DET-002): Enumerasi IDOR 4x ke item milik marga lain
    for idx, item_id in enumerate((1, 2, 3, 4)):
        logs.append(
            {
                "waktu": ts(120 + idx * 10),
                "layanan": "tanahkita-web",
                "sumber": "app+caddy",
                "event": "akses_ditolak",
                "source_ip": "198.51.100.77",
                "userId": "u-penyerang-01",
                "itemId": item_id,
                "rute": "PATCH /api/v1/item/[id]",
                "alasan": "bukan_pemilik_atau_tidak_ada",
                "label": "TP: Enumerasi IDOR lintas item milik marga lain",
            }
        )

    # Skenario Serangan 3 (TP DET-003): Probing SQLi & XSS nyata
    logs.append(
        {
            "waktu": ts(190),
            "layanan": "tanahkita-web",
            "sumber": "app+caddy",
            "event": "pencarian_mencurigakan",
            "source_ip": "198.51.100.88",
            "rute": "GET /api/v1/item",
            "pola_ringkas": "%' OR 1=1-- ",
            "label": "TP: Serangan SQL Injection pada ?q=",
        }
    )
    logs.append(
        {
            "waktu": ts(210),
            "layanan": "tanahkita-web",
            "sumber": "app+caddy",
            "event": "pencarian_mencurigakan",
            "source_ip": "198.51.100.88",
            "rute": "GET /api/v1/item",
            "pola_ringkas": "<img src=x onerror=alert(1)>",
            "label": "TP: Probing Stored XSS pada ?q=",
        }
    )

    # Skenario Serangan 4 (TP DET-004): Probing privilege escalation ke /api/v1/pengguna (403)
    for idx in range(2):
        logs.append(
            {
                "waktu": ts(240 + idx * 12),
                "layanan": "tanahkita-web",
                "sumber": "app+caddy",
                "event": "akses_ditolak",
                "source_ip": "198.51.100.77",
                "userId": "u-penyerang-01",
                "peran": "PENGGUNA",
                "rute": "GET /api/v1/pengguna",
                "alasan": "izin_ditolak",
                "label": "TP: Probing eskalasi hak ke endpoint ADMIN /api/v1/pengguna",
            }
        )

    return logs


def main() -> int:
    logs = build_synthetic_centralized_logs()
    with tempfile.NamedTemporaryFile("w+", suffix=".jsonl", delete=True, encoding="utf-8") as tmp:
        for row in logs:
            tmp.write(json.dumps(row) + "\n")
        tmp.flush()

        print(f"Simulasi Log Terpusat UTC (tanpa rahasia) — {len(logs)} entri dibuat.")
        print()

        raw_alerts = evaluate_logs(logs, raw_mode=True)
        print(f"[1] SEBELUM TUNING (Ambang Naif): {len(raw_alerts)} alert muncul")
        for a in raw_alerts:
            status = "FALSE POSITIVE" if "FP-kandidat" in a["contoh_skenario"] else "TRUE POSITIVE"
            print(
                f"    - [{status}] {a['rule_id']} ({a['severity']}) | Aktor={a['aktor']} "
                f"| Count={a['jumlah_kejadian']} | {a['contoh_skenario']}"
            )

        print()
        tuned_alerts = evaluate_logs(logs, raw_mode=False)
        print(f"[2] SESUDAH TUNING (Aturan Produksi): {len(tuned_alerts)} alert muncul")
        for a in tuned_alerts:
            status = "FALSE POSITIVE" if "FP-kandidat" in a["contoh_skenario"] else "TRUE POSITIVE"
            print(
                f"    - [{status}] {a['rule_id']} ({a['severity']}) | Aktor={a['aktor']} "
                f"| Count={a['jumlah_kejadian']} | {a['contoh_skenario']}"
            )

        fp_after = [a for a in tuned_alerts if "FP-kandidat" in a["contoh_skenario"]]
        assert len(fp_after) == 0, "Tuning gagal: masih ada False Positive!"
        assert len(tuned_alerts) == 5, f"Harusnya 5 True Positive alerts, didapat {len(tuned_alerts)}"

    print("\n[OK] Simulasi deteksi berhasil: semua serangan terdeteksi & 0 False Positive pasca-tuning.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
