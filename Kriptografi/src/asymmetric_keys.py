"""Modul Manajemen Kunci Publik Asimetris & Siklus Hidup Kunci — TanahKita v0.3.

Mengimplementasikan mekanisme kunci publik standar sesuai dokumen resmi:
- Ed25519 (RFC 8032 / NIST FIPS 186-5) untuk tanda tangan digital nirsangkal (*non-repudiation*).
- X25519 (RFC 7748) untuk pertukaran kunci Diffie-Hellman (ECDH) pada enkripsi hibrida.
- Verifikasi keaslian kunci publik berbasis *SHA-256 fingerprint pinning* pada `TrustedKeyRegistry`.
- Siklus hidup kunci lengkap: pembangkitan (*generation*), penyimpanan aman di luar repo (`0600`),
  rotasi (*rotation*), pencabutan (*revocation*), pemusnahan (*destruction*), serta penanganan kunci bocor.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import stat
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Tuple

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
from cryptography.hazmat.primitives.asymmetric.x25519 import (
    X25519PrivateKey,
    X25519PublicKey,
)

KEY_ID_PATTERN = re.compile(r"^[A-Za-z0-9_\-]{3,64}$")
RAW_PUBLIC_KEY_BYTES = 32  # Ed25519 & X25519 sama-sama memakai kunci publik mentah 32 byte
VALID_ALGORITHMS = {"Ed25519", "X25519"}
STATUS_ACTIVE = "ACTIVE"
STATUS_ROTATED = "ROTATED"
STATUS_REVOKED = "REVOKED"


class KeyStorageError(PermissionError):
    """Galat ketika penyimpanan atau izin berkas kunci privat melanggar kebijakan keamanan."""


class KeyRegistryError(ValueError):
    """Galat dasar pada registri kunci publik tepercaya."""


class UntrustedKeyError(KeyRegistryError):
    """Galat gagal tertutup (*fail-closed*) bila kunci tidak terdaftar atau fingerprint tidak cocok."""


class KeyRevokedError(KeyRegistryError):
    """Galat gagal tertutup bila kunci telah dicabut (*revoked*) akibat rotasi darurat/kompromi."""


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _validate_key_id(key_id: str) -> str:
    if not isinstance(key_id, str) or not KEY_ID_PATTERN.match(key_id):
        raise ValueError(
            "Format key_id tidak sah; gunakan 3-64 karakter alfanumerik, '_' atau '-'."
        )
    return key_id


def compute_public_key_fingerprint(public_key_bytes: bytes) -> str:
    """Menghitung sidik jari SHA-256 kanonis atas kunci publik mentah 32-byte."""
    if not isinstance(public_key_bytes, bytes) or len(public_key_bytes) != RAW_PUBLIC_KEY_BYTES:
        raise ValueError("Kunci publik mentah Ed25519/X25519 wajib tepat 32 byte.")
    return "SHA256:" + hashlib.sha256(public_key_bytes).hexdigest()


@dataclass
class PublicKeyRecord:
    """Entri kunci publik dalam registri tepercaya TanahKita."""

    key_id: str
    owner_id: str
    role: str
    algorithm: str
    public_key_hex: str
    fingerprint: str
    status: str
    created_at: str
    revoked_at: str | None = None
    revocation_reason: str | None = None


class TrustedKeyRegistry:
    """Registri kunci publik tersemat (*pinned key registry*) untuk memverifikasi keaslian kunci."""

    def __init__(self) -> None:
        self._records: Dict[str, PublicKeyRecord] = {}

    def register_public_key(
        self,
        key_id: str,
        owner_id: str,
        role: str,
        algorithm: str,
        public_key_bytes: bytes,
    ) -> PublicKeyRecord:
        _validate_key_id(key_id)
        if key_id in self._records:
            raise KeyRegistryError(f"key_id '{key_id}' sudah terdaftar di registri.")
        if algorithm not in VALID_ALGORITHMS:
            raise KeyRegistryError(f"Algoritma kunci '{algorithm}' tidak didukung.")
        if not owner_id or not role:
            raise KeyRegistryError("owner_id dan role pemilik kunci wajib diisi.")

        fingerprint = compute_public_key_fingerprint(public_key_bytes)
        record = PublicKeyRecord(
            key_id=key_id,
            owner_id=owner_id,
            role=role,
            algorithm=algorithm,
            public_key_hex=public_key_bytes.hex(),
            fingerprint=fingerprint,
            status=STATUS_ACTIVE,
            created_at=_utc_now_iso(),
        )
        self._records[key_id] = record
        return record

    def get_record(self, key_id: str) -> PublicKeyRecord:
        record = self._records.get(key_id)
        if record is None:
            raise UntrustedKeyError(
                f"Kunci publik '{key_id}' tidak terdaftar pada registri tepercaya."
            )
        return record

    def verify_public_key_authenticity(
        self,
        key_id: str,
        expected_fingerprint: str,
    ) -> PublicKeyRecord:
        """Memverifikasi keaslian kunci publik dengan pembandingan waktu-konstan fingerprint SHA-256."""
        record = self.get_record(key_id)
        if record.status == STATUS_REVOKED:
            raise KeyRevokedError(
                f"Kunci '{key_id}' telah dicabut ({record.revocation_reason or 'REVOKED'})."
            )
        if not hmac.compare_digest(record.fingerprint, expected_fingerprint):
            raise UntrustedKeyError(
                f"Sidik jari kunci publik '{key_id}' tidak cocok (*fingerprint pinning mismatch*)!"
            )
        return record

    def get_ed25519_public_key(
        self,
        key_id: str,
        *,
        allow_rotated: bool = True,
        expected_fingerprint: str | None = None,
    ) -> Ed25519PublicKey:
        record = self.get_record(key_id)
        if record.algorithm != "Ed25519":
            raise KeyRegistryError(
                f"Kunci '{key_id}' bertipe {record.algorithm}, bukan Ed25519."
            )
        if record.status == STATUS_REVOKED:
            raise KeyRevokedError(
                f"Kunci tanda tangan '{key_id}' telah dicabut pada {record.revoked_at}."
            )
        if record.status == STATUS_ROTATED and not allow_rotated:
            raise KeyRegistryError(
                f"Kunci '{key_id}' sudah berstatus ROTATED dan ditolak untuk operasi aktif."
            )
        if expected_fingerprint is not None and not hmac.compare_digest(
            record.fingerprint, expected_fingerprint
        ):
            raise UntrustedKeyError(
                f"Keaslian kunci publik Ed25519 '{key_id}' gagal diverifikasi terhadap fingerprint tersemat."
            )
        return Ed25519PublicKey.from_public_bytes(bytes.fromhex(record.public_key_hex))

    def get_x25519_public_key(
        self,
        key_id: str,
        *,
        allow_rotated: bool = False,
        expected_fingerprint: str | None = None,
    ) -> X25519PublicKey:
        record = self.get_record(key_id)
        if record.algorithm != "X25519":
            raise KeyRegistryError(
                f"Kunci '{key_id}' bertipe {record.algorithm}, bukan X25519."
            )
        if record.status == STATUS_REVOKED:
            raise KeyRevokedError(
                f"Kunci penerima X25519 '{key_id}' telah dicabut pada {record.revoked_at}."
            )
        if record.status == STATUS_ROTATED and not allow_rotated:
            raise KeyRegistryError(
                f"Kunci '{key_id}' berstatus ROTATED dan tidak boleh dipakai untuk enkripsi baru."
            )
        if expected_fingerprint is not None and not hmac.compare_digest(
            record.fingerprint, expected_fingerprint
        ):
            raise UntrustedKeyError(
                f"Keaslian kunci publik X25519 '{key_id}' gagal diverifikasi terhadap fingerprint tersemat."
            )
        return X25519PublicKey.from_public_bytes(bytes.fromhex(record.public_key_hex))

    def mark_rotated(self, key_id: str) -> PublicKeyRecord:
        record = self.get_record(key_id)
        if record.status == STATUS_REVOKED:
            raise KeyRevokedError(f"Kunci '{key_id}' sudah REVOKED sehingga tidak dapat dirotasi.")
        record.status = STATUS_ROTATED
        return record

    def revoke_key(self, key_id: str, reason: str = "COMPROMISED") -> PublicKeyRecord:
        record = self.get_record(key_id)
        record.status = STATUS_REVOKED
        record.revoked_at = _utc_now_iso()
        record.revocation_reason = reason
        return record


class AsymmetricKeyLifecycleManager:
    """Pengelola siklus hidup kunci privat asimetris di luar direktori repositori (`0600`)."""

    def __init__(self, keystore_dir: Path | str, registry: TrustedKeyRegistry) -> None:
        resolved = Path(keystore_dir).expanduser().resolve()
        repo_root = Path(__file__).resolve().parents[2]
        try:
            resolved.relative_to(repo_root)
            raise KeyStorageError(
                f"PELANGGARAN KEAMANAN: Direktori keystore ({resolved}) berada di dalam repositori ({repo_root})!"
            )
        except ValueError:
            pass

        self.keystore_dir = resolved
        self.registry = registry
        self.keystore_dir.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(self.keystore_dir, stat.S_IRWXU)  # 0700
        except OSError:
            pass

    def _private_key_path(self, key_id: str) -> Path:
        safe_id = _validate_key_id(key_id)
        return self.keystore_dir / f"{safe_id}.pem"

    def _save_private_key_pem(
        self,
        key_id: str,
        private_key: Ed25519PrivateKey | X25519PrivateKey,
    ) -> Path:
        path = self._private_key_path(key_id)
        pem_bytes = private_key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        )
        path.write_bytes(pem_bytes)
        os.chmod(path, stat.S_IRUSR | stat.S_IWUSR)  # 0600 (-rw-------)
        return path

    def _check_key_file_permissions(self, path: Path) -> None:
        if not path.exists():
            raise KeyStorageError(f"Berkas kunci privat tidak ditemukan: {path}")
        mode = stat.S_IMODE(os.stat(path).st_mode)
        if mode & 0o077 != 0:
            raise KeyStorageError(
                f"Izin berkas kunci privat terlalu longgar ({oct(mode)}); wajib 0o600!"
            )

    def generate_ed25519_keypair(
        self,
        owner_id: str,
        role: str,
        key_id: str,
    ) -> Tuple[PublicKeyRecord, Path]:
        """Membangkitkan pasangan kunci Ed25519 baru, menyimpan privat 0600, & mendaftarkan publik."""
        priv = Ed25519PrivateKey.generate()
        pub_bytes = priv.public_key().public_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PublicFormat.Raw,
        )
        record = self.registry.register_public_key(
            key_id=key_id,
            owner_id=owner_id,
            role=role,
            algorithm="Ed25519",
            public_key_bytes=pub_bytes,
        )
        priv_path = self._save_private_key_pem(key_id, priv)
        return record, priv_path

    def generate_x25519_keypair(
        self,
        owner_id: str,
        role: str,
        key_id: str,
    ) -> Tuple[PublicKeyRecord, Path]:
        """Membangkitkan pasangan kunci X25519 baru, menyimpan privat 0600, & mendaftarkan publik."""
        priv = X25519PrivateKey.generate()
        pub_bytes = priv.public_key().public_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PublicFormat.Raw,
        )
        record = self.registry.register_public_key(
            key_id=key_id,
            owner_id=owner_id,
            role=role,
            algorithm="X25519",
            public_key_bytes=pub_bytes,
        )
        priv_path = self._save_private_key_pem(key_id, priv)
        return record, priv_path

    def load_ed25519_private_key(self, key_id: str) -> Ed25519PrivateKey:
        record = self.registry.get_record(key_id)
        if record.algorithm != "Ed25519":
            raise KeyRegistryError(f"Kunci '{key_id}' bukan kunci tanda tangan Ed25519.")
        if record.status == STATUS_REVOKED:
            raise KeyRevokedError(
                f"Penandatanganan ditolak: kunci '{key_id}' berstatus REVOKED."
            )
        if record.status == STATUS_ROTATED:
            raise KeyRegistryError(
                f"Penandatanganan ditolak: kunci '{key_id}' telah dirotasi (ROTATED)."
            )
        path = self._private_key_path(key_id)
        self._check_key_file_permissions(path)
        loaded = serialization.load_pem_private_key(path.read_bytes(), password=None)
        if not isinstance(loaded, Ed25519PrivateKey):
            raise KeyStorageError(f"Berkas kunci '{key_id}' tidak memuat Ed25519PrivateKey.")
        return loaded

    def load_x25519_private_key(
        self,
        key_id: str,
        *,
        allow_rotated: bool = True,
    ) -> X25519PrivateKey:
        record = self.registry.get_record(key_id)
        if record.algorithm != "X25519":
            raise KeyRegistryError(f"Kunci '{key_id}' bukan kunci pertukaran X25519.")
        if record.status == STATUS_REVOKED:
            raise KeyRevokedError(
                f"Dekripsi ditolak: kunci '{key_id}' berstatus REVOKED."
            )
        if record.status == STATUS_ROTATED and not allow_rotated:
            raise KeyRegistryError(f"Kunci '{key_id}' berstatus ROTATED.")
        path = self._private_key_path(key_id)
        self._check_key_file_permissions(path)
        loaded = serialization.load_pem_private_key(path.read_bytes(), password=None)
        if not isinstance(loaded, X25519PrivateKey):
            raise KeyStorageError(f"Berkas kunci '{key_id}' tidak memuat X25519PrivateKey.")
        return loaded

    def destroy_private_key(self, key_id: str) -> bool:
        """Memusnahkan berkas kunci privat dengan penimpaan byte acak + nol sebelum unlink."""
        path = self._private_key_path(key_id)
        if not path.exists():
            return False
        size = max(path.stat().st_size, 64)
        with path.open("r+b") as handle:
            handle.write(secrets.token_bytes(size))
            handle.flush()
            handle.seek(0)
            handle.write(b"\x00" * size)
            handle.flush()
        path.unlink()
        return True

    def rotate_signing_key(
        self,
        old_key_id: str,
        new_key_id: str,
    ) -> Tuple[PublicKeyRecord, Path]:
        """Merotasi kunci tanda tangan Ed25519 aktif menjadi ROTATED dan membuat kunci baru."""
        old_record = self.registry.get_record(old_key_id)
        if old_record.algorithm != "Ed25519":
            raise KeyRegistryError("rotate_signing_key hanya mendukung kunci Ed25519.")
        self.registry.mark_rotated(old_key_id)
        return self.generate_ed25519_keypair(
            owner_id=old_record.owner_id,
            role=old_record.role,
            key_id=new_key_id,
        )

    def handle_key_compromise(
        self,
        compromised_key_id: str,
        replacement_key_id: str,
        reason: str = "COMPROMISED",
    ) -> Tuple[PublicKeyRecord, PublicKeyRecord, Path]:
        """Prosedur penanganan kunci bocor: revoke -> destroy -> generate replacement."""
        old_record = self.registry.get_record(compromised_key_id)
        revoked_record = self.registry.revoke_key(compromised_key_id, reason=reason)
        self.destroy_private_key(compromised_key_id)

        if old_record.algorithm == "Ed25519":
            new_record, new_path = self.generate_ed25519_keypair(
                owner_id=old_record.owner_id,
                role=old_record.role,
                key_id=replacement_key_id,
            )
        else:
            new_record, new_path = self.generate_x25519_keypair(
                owner_id=old_record.owner_id,
                role=old_record.role,
                key_id=replacement_key_id,
            )
        return revoked_record, new_record, new_path
