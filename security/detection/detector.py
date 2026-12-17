#!/usr/bin/env python3
"""Mesin Evaluasi Aturan Deteksi Log Terpusat — TanahKita (`sec-0.3`).

Membaca aliran log JSONL terpusat (aplikasi `tanahkita-web` + reverse proxy `caddy`)
dengan cap waktu UTC tersinkron, mengevaluasi 4 aturan deteksi (`DET-001` s.d. `DET-004`),
dan mendukung perbandingan mode sebelum tuning (`--raw-mode`) vs sesudah tuning (`default`).
"""

from __future__ import annotations

import argparse
import json
import re
from collections import defaultdict, deque
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Deque, Dict, List

SQLI_TRUE_PATTERN = re.compile(
    r"(?:'\s*or\s+1\s*=\s*1|union\s+select|;\s*drop\s+table|<script\b|onerror\s*=|onload\s*=)",
    re.IGNORECASE,
)


def parse_utc_timestamp(ts: str) -> datetime:
    normalized = ts.replace("Z", "+00:00")
    return datetime.fromisoformat(normalized)


def load_logs(log_path: Path) -> List[Dict[str, Any]]:
    events: List[Dict[str, Any]] = []
    with log_path.open("r", encoding="utf-8") as handle:
        for line_no, raw in enumerate(handle, start=1):
            stripped = raw.strip()
            if not stripped:
                continue
            try:
                obj = json.loads(stripped)
            except json.JSONDecodeError as exc:
                raise ValueError(f"Baris log #{line_no} bukan JSON valid: {exc}") from exc
            if "waktu" not in obj or "event" not in obj:
                continue
            events.append(obj)
    events.sort(key=lambda item: parse_utc_timestamp(str(item["waktu"])))
    return events


def evaluate_logs(events: List[Dict[str, Any]], raw_mode: bool = False) -> List[Dict[str, Any]]:
    alerts: List[Dict[str, Any]] = []

    login_windows: Dict[str, Deque[Dict[str, Any]]] = defaultdict(deque)
    idor_windows: Dict[str, Deque[Dict[str, Any]]] = defaultdict(deque)
    admin_windows: Dict[str, Deque[Dict[str, Any]]] = defaultdict(deque)

    login_threshold = 2 if raw_mode else 5
    idor_threshold = 1 if raw_mode else 3
    admin_threshold = 1 if raw_mode else 2

    triggered_keys = set()

    for ev in events:
        ts = parse_utc_timestamp(str(ev["waktu"]))
        event_name = str(ev.get("event", ""))
        source_ip = str(ev.get("source_ip", "unknown"))
        user_id = str(ev.get("userId", "")) or source_ip
        rute = str(ev.get("rute", ""))
        alasan = str(ev.get("alasan", ""))

        # DET-001: Brute-force login_gagal
        if event_name == "login_gagal":
            q = login_windows[source_ip]
            q.append(ev)
            cutoff = ts - timedelta(seconds=60)
            while q and parse_utc_timestamp(str(q[0]["waktu"])) < cutoff:
                q.popleft()
            alert_key = ("DET-001", source_ip)
            if len(q) >= login_threshold and alert_key not in triggered_keys:
                triggered_keys.add(alert_key)
                alerts.append(
                    {
                        "rule_id": "DET-001",
                        "severity": "HIGH",
                        "nama": "Brute-Force Percobaan Login Berulang",
                        "aktor": source_ip,
                        "jumlah_kejadian": len(q),
                        "waktu_awal": q[0]["waktu"],
                        "waktu_terdeteksi": ev["waktu"],
                        "contoh_skenario": ev.get("label", "-"),
                    }
                )

        # DET-002: IDOR / Akses Ditolak pada endpoint Item
        if event_name == "akses_ditolak" and any(
            rute.startswith(prefix)
            for prefix in ("PATCH /api/v1/item", "DELETE /api/v1/item", "POST /api/v1/item")
        ):
            actor_key = f"{user_id}@{source_ip}"
            q = idor_windows[actor_key]
            q.append(ev)
            cutoff = ts - timedelta(seconds=120)
            while q and parse_utc_timestamp(str(q[0]["waktu"])) < cutoff:
                q.popleft()
            alert_key = ("DET-002", actor_key)
            if len(q) >= idor_threshold and alert_key not in triggered_keys:
                triggered_keys.add(alert_key)
                alerts.append(
                    {
                        "rule_id": "DET-002",
                        "severity": "HIGH",
                        "nama": "Enumerasi IDOR & Akses Tidak Sah Berulang",
                        "aktor": actor_key,
                        "jumlah_kejadian": len(q),
                        "waktu_awal": q[0]["waktu"],
                        "waktu_terdeteksi": ev["waktu"],
                        "contoh_skenario": ev.get("label", "-"),
                    }
                )

        # DET-003: Probing SQLi / XSS pada ?q=
        if event_name == "pencarian_mencurigakan":
            sample = str(ev.get("pola_ringkas", ""))
            if raw_mode or SQLI_TRUE_PATTERN.search(sample):
                alerts.append(
                    {
                        "rule_id": "DET-003",
                        "severity": "CRITICAL",
                        "nama": "Probing SQL Injection & Stored XSS",
                        "aktor": source_ip,
                        "jumlah_kejadian": 1,
                        "waktu_awal": ev["waktu"],
                        "waktu_terdeteksi": ev["waktu"],
                        "contoh_skenario": ev.get("label", "-"),
                    }
                )

        # DET-004: Probing Endpoint Administrasi Pengguna (403 Forbidden)
        if (
            event_name == "akses_ditolak"
            and rute == "GET /api/v1/pengguna"
            and alasan == "izin_ditolak"
        ):
            actor_key = f"{user_id}@{source_ip}"
            q = admin_windows[actor_key]
            q.append(ev)
            cutoff = ts - timedelta(seconds=300)
            while q and parse_utc_timestamp(str(q[0]["waktu"])) < cutoff:
                q.popleft()
            alert_key = ("DET-004", actor_key)
            if len(q) >= admin_threshold and alert_key not in triggered_keys:
                triggered_keys.add(alert_key)
                alerts.append(
                    {
                        "rule_id": "DET-004",
                        "severity": "MEDIUM",
                        "nama": "Probing Endpoint Administrasi Pengguna (403)",
                        "aktor": actor_key,
                        "jumlah_kejadian": len(q),
                        "waktu_awal": q[0]["waktu"],
                        "waktu_terdeteksi": ev["waktu"],
                        "contoh_skenario": ev.get("label", "-"),
                    }
                )

    return alerts


def main() -> int:
    parser = argparse.ArgumentParser(description="Detektor Log Keamanan TanahKita")
    parser.add_argument("--log", required=True, help="Jalur berkas log JSONL terpusat")
    parser.add_argument(
        "--raw-mode",
        action="store_true",
        help="Gunakan ambang awal sebelum tuning (menunjukkan potensi False Positive)",
    )
    parser.add_argument("--json", action="store_true", help="Cetak hasil dalam JSON")
    args = parser.parse_args()

    events = load_logs(Path(args.log))
    alerts = evaluate_logs(events, raw_mode=args.raw_mode)

    if args.json:
        print(json.dumps({"total_events": len(events), "alerts": alerts}, indent=2))
    else:
        mode_label = "SEBELUM TUNING (--raw-mode)" if args.raw_mode else "SESUDAH TUNING (PRODUKSI)"
        print(f"=== Hasil Evaluasi Deteksi [{mode_label}] | Total Log: {len(events)} ===")
        for idx, alert in enumerate(alerts, start=1):
            print(
                f"{idx}. [{alert['severity']}] {alert['rule_id']} — {alert['nama']} "
                f"| Aktor: {alert['aktor']} | Jumlah: {alert['jumlah_kejadian']} "
                f"| Waktu: {alert['waktu_terdeteksi']} | Skenario: {alert['contoh_skenario']}"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
