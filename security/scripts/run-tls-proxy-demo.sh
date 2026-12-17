#!/usr/bin/env bash
set -euo pipefail

# Skrip demo reverse proxy TLS 1.2/1.3 + HSTS lokal menggunakan Caddy (tanpa Docker & tanpa sudo).
# Membuka HTTPS di https://127.0.0.1:8443 menuju Next.js lokal http://127.0.0.1:3000.

TMP_DIR="$(mktemp -d /tmp/tanahkita_caddy_demo.XXXXXX)"
cleanup() {
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

openssl req -x509 -newkey rsa:2048 -nodes \
  -keyout "${TMP_DIR}/key.pem" -out "${TMP_DIR}/cert.pem" \
  -days 30 -subj "/CN=127.0.0.1" -addext "subjectAltName=IP:127.0.0.1,DNS:localhost" >/dev/null 2>&1

cat > "${TMP_DIR}/Caddyfile" <<EOF
{
	auto_https disable_redirects
	admin off
}

https://127.0.0.1:8443 {
	tls ${TMP_DIR}/cert.pem ${TMP_DIR}/key.pem {
		protocols tls1.2 tls1.3
	}

	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
		X-Content-Type-Options "nosniff"
		X-Frame-Options "DENY"
		Referrer-Policy "strict-origin-when-cross-origin"
		-Server
	}

	reverse_proxy 127.0.0.1:3000
}
EOF

echo "[TanahKita] Reverse proxy Caddy TLS 1.2/1.3 + HSTS aktif di https://127.0.0.1:8443 -> 127.0.0.1:3000"
echo "[TanahKita] Tekan Ctrl+C untuk berhenti."
HOME="${TMP_DIR}" XDG_DATA_HOME="${TMP_DIR}/data" XDG_CONFIG_HOME="${TMP_DIR}/config" \
  caddy run --config "${TMP_DIR}/Caddyfile" --adapter caddyfile
