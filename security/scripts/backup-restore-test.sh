#!/usr/bin/env bash
set -euo pipefail

# Uji Otomatis Cadangan & Pemulihan (Backup-Restore) PostgreSQL 18 — TanahKita (`sec-0.3`)
# Membuat dump terkompresi dari database sumber, menguji restore ke DB verifikasi terpisah,
# membandingkan jumlah baris tabel utama, lalu membersihkan DB verifikasi sementara.

PG_BIN="${PG_BIN:-/opt/homebrew/opt/postgresql@18/bin}"
PG_HOST="${PG_HOST:-localhost}"
PG_PORT="${PG_PORT:-5432}"
SOURCE_DB="${SOURCE_DB:-produk}"
TEST_DB="${TEST_DB:-tanahkita_restore_uji}"

TMP_DIR="$(mktemp -d /tmp/tanahkita_backup_test.XXXXXX)"
cleanup() {
  "${PG_BIN}/dropdb" -h "${PG_HOST}" -p "${PG_PORT}" --if-exists "${TEST_DB}" >/dev/null 2>&1 || true
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

DUMP_FILE="${TMP_DIR}/${SOURCE_DB}_$(date -u +%Y%m%dT%H%M%SZ).dump"

echo "=== Uji Backup & Restore PostgreSQL 18 (${SOURCE_DB} -> ${TEST_DB}) ==="
echo "Waktu mulai (UTC): $(date -u +%Y-%m-%dT%H:%M:%SZ)"

# 1. Dump terkompresi + checksum SHA-256
"${PG_BIN}/pg_dump" -h "${PG_HOST}" -p "${PG_PORT}" -Fc "${SOURCE_DB}" -f "${DUMP_FILE}"
chmod 600 "${DUMP_FILE}"
DUMP_BYTES="$(wc -c < "${DUMP_FILE}" | tr -d ' ')"
DUMP_SHA256="$(shasum -a 256 "${DUMP_FILE}" | awk '{print $1}')"
echo "Berkas dump  : ${DUMP_BYTES} byte"
echo "SHA-256 dump : ${DUMP_SHA256}"

# 2. Siapkan DB uji baru dan ukur waktu restore secara presisi
"${PG_BIN}/dropdb" -h "${PG_HOST}" -p "${PG_PORT}" --if-exists "${TEST_DB}"
"${PG_BIN}/createdb" -h "${PG_HOST}" -p "${PG_PORT}" "${TEST_DB}"

RESTORE_SECONDS="$(python3 - "${PG_BIN}/pg_restore" "${PG_HOST}" "${PG_PORT}" "${TEST_DB}" "${DUMP_FILE}" <<'PYEOF'
import subprocess, sys, time
pg_restore, host, port, db, dump_path = sys.argv[1:6]
t0 = time.perf_counter()
proc = subprocess.run(
    [pg_restore, "-h", host, "-p", port, "-d", db, "--no-owner", "--no-privileges", dump_path],
    capture_output=True,
    text=True,
)
dt = time.perf_counter() - t0
if proc.returncode != 0:
    sys.stderr.write(proc.stderr)
    sys.exit(proc.returncode)
print(f"{dt:.3f}")
PYEOF
)"
echo "Waktu restore: ${RESTORE_SECONDS} detik"

# 3. Verifikasi kecocokan jumlah baris tabel utama sumber vs hasil restore
for tbl in "Item" "Ulasan" "user"; do
  SRC_CNT="$("${PG_BIN}/psql" -h "${PG_HOST}" -p "${PG_PORT}" -d "${SOURCE_DB}" -tAc "SELECT count(*) FROM \"${tbl}\";")"
  DST_CNT="$("${PG_BIN}/psql" -h "${PG_HOST}" -p "${PG_PORT}" -d "${TEST_DB}" -tAc "SELECT count(*) FROM \"${tbl}\";")"
  echo "Tabel \"${tbl}\": sumber=${SRC_CNT} | restored=${DST_CNT}"
  if [ "${SRC_CNT}" != "${DST_CNT}" ]; then
    echo "GALAT: Ketidakcocokan baris pada tabel ${tbl}!" >&2
    exit 1
  fi
done

echo "[OK] Uji restore berhasil 100% dan DB sementara ${TEST_DB} dibersihkan otomatis."
