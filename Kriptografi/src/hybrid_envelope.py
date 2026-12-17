"""Modul Amplop Klaim Tanah Adat Hibrida & Tanda Tangan Digital Nirsangkal — TanahKita v0.3.

Mengintegrasikan tiga lapisan kriptografi produk TanahKita:
- Tugas 1 (`hasher.py`): Manifes sidik jari SHA-256 berkas bukti fisik.
- Tugas 2 (`validator.py`, `aead_archive.py`): Validasi allowlist kanonis & AEAD `AES-256-GCM`.
- Tugas 3 (`asymmetric_keys.py` + modul ini):
  1. Pertukaran kunci ephemeral `X25519` (RFC 7748) + `HKDF-SHA256` (RFC 5869) untuk menurunkan
     Content Encryption Key (CEK) 256-bit sekali pakai bagi penerima sah (`Verifikator BPN/Adat`).
  2. Tanda tangan digital asimetris `Ed25519` (RFC 8032 / NIST FIPS 186-5) oleh `Tetua Adat`
     atas seluruh metadata amplop dan ciphertext terautentikasi (*sign-then-encrypt / Sign-after-AEAD*),
     menutup keterbatasan `K2` (kunci simetris bersama tidak memberi sifat nirsangkal).
"""

from __future__ import annotations

import json
from typing import Any, Dict

from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.x25519 import (
    X25519PrivateKey,
    X25519PublicKey,
)
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

try:
    from .aead_archive import decrypt_bytes_aead, encrypt_bytes_aead
    from .asymmetric_keys import (
        AsymmetricKeyLifecycleManager,
        TrustedKeyRegistry,
    )
    from .hasher import create_document_fingerprint, verify_hash
    from .validator import (
        canonicalize_json_bytes,
        normalize_text,
        validate_and_normalize_claim_payload,
    )
except ImportError:
    from aead_archive import decrypt_bytes_aead, encrypt_bytes_aead
    from asymmetric_keys import (
        AsymmetricKeyLifecycleManager,
        TrustedKeyRegistry,
    )
    from hasher import create_document_fingerprint, verify_hash
    from validator import (
        canonicalize_json_bytes,
        normalize_text,
        validate_and_normalize_claim_payload,
    )

ENVELOPE_VERSION = "0.3"
SIGNATURE_DOMAIN_PREFIX = b"tanahkita:v0.3:ed25519-endorsement|"
HYBRID_CEK_BYTES = 32
REQUIRED_ENVELOPE_KEYS = {
    "version",
    "claim_id",
    "marga",
    "lokasi",
    "signer_key_id",
    "signer_fingerprint",
    "recipient_key_id",
    "recipient_fingerprint",
    "ephemeral_public_key_hex",
    "ciphertext_packet_hex",
    "signature_hex",
}


def build_hybrid_aad(
    claim_id: str,
    marga: str,
    lokasi: str,
    signer_key_id: str,
    recipient_key_id: str,
) -> bytes:
    """Menyusun AAD kanonis yang mengikat konteks klaim, penanda tangan, dan penerima."""
    cid = normalize_text(claim_id, "claim_id", min_len=3, max_len=32)
    mrg = normalize_text(marga, "marga", min_len=2, max_len=100)
    lok = normalize_text(lokasi, "lokasi", min_len=3, max_len=150)
    return (
        f"tanahkita:v0.3|claim_id={cid}|marga={mrg}|lokasi={lok}"
        f"|signer={signer_key_id}|recipient={recipient_key_id}"
    ).encode("utf-8")


def derive_hybrid_cek(
    shared_secret: bytes,
    ephemeral_pub_raw: bytes,
    recipient_pub_raw: bytes,
    aad: bytes,
) -> bytes:
    """Menurunkan CEK 256-bit AES-GCM dari rahasia bersama X25519 via HKDF-SHA256 (RFC 5869)."""
    if len(shared_secret) != 32 or len(ephemeral_pub_raw) != 32 or len(recipient_pub_raw) != 32:
        raise ValueError("Kunci atau shared secret X25519 harus tepat 32 byte.")
    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=HYBRID_CEK_BYTES,
        salt=ephemeral_pub_raw + recipient_pub_raw,
        info=b"tanahkita:v0.3:hybrid-x25519-aes256gcm|" + aad,
    )
    return hkdf.derive(shared_secret)


def _canonical_signing_payload(envelope: Dict[str, Any]) -> bytes:
    """Menyusun payload kanonis berpemisah domain untuk ditandatangani dengan Ed25519."""
    body = {
        "version": envelope["version"],
        "claim_id": envelope["claim_id"],
        "marga": envelope["marga"],
        "lokasi": envelope["lokasi"],
        "signer_key_id": envelope["signer_key_id"],
        "signer_fingerprint": envelope["signer_fingerprint"],
        "recipient_key_id": envelope["recipient_key_id"],
        "recipient_fingerprint": envelope["recipient_fingerprint"],
        "ephemeral_public_key_hex": envelope["ephemeral_public_key_hex"],
        "ciphertext_packet_hex": envelope["ciphertext_packet_hex"],
    }
    return SIGNATURE_DOMAIN_PREFIX + canonicalize_json_bytes(body)


def _validate_envelope_shape(envelope: Dict[str, Any]) -> None:
    if not isinstance(envelope, dict):
        raise ValueError("Amplop hibrida harus berupa dictionary.")
    missing = REQUIRED_ENVELOPE_KEYS - set(envelope.keys())
    if missing:
        raise ValueError(f"Struktur amplop tidak lengkap; kolom hilang: {sorted(missing)}")
    if envelope["version"] != ENVELOPE_VERSION:
        raise ValueError(f"Versi amplop tidak didukung: {envelope['version']}.")


def seal_and_sign_claim_envelope(
    claim_payload: Dict[str, Any],
    raw_document_bytes: bytes,
    signer_key_id: str,
    recipient_key_id: str,
    key_manager: AsymmetricKeyLifecycleManager,
    registry: TrustedKeyRegistry,
    *,
    expected_recipient_fingerprint: str | None = None,
    doc_type: str = "SURAT_PERNYATAAN_ULAYAT",
) -> Dict[str, Any]:
    """Menyegel arsip klaim (X25519+HKDF+AES-256-GCM) & menandatangani amplop (Ed25519)."""
    if not isinstance(raw_document_bytes, bytes) or len(raw_document_bytes) == 0:
        raise ValueError("Berkas dokumen bukti (`raw_document_bytes`) wajib non-kosong.")

    normalized = validate_and_normalize_claim_payload(claim_payload)
    fingerprint_manifest = create_document_fingerprint(
        doc_id=normalized["claim_id"],
        doc_type=doc_type,
        raw_content=raw_document_bytes,
        marga=normalized["marga"],
        lokasi=normalized["lokasi"],
        timestamp=normalized["timestamp"],
    )

    signer_record = registry.get_record(signer_key_id)
    signer_priv = key_manager.load_ed25519_private_key(signer_key_id)

    recipient_record = registry.get_record(recipient_key_id)
    recipient_pub = registry.get_x25519_public_key(
        recipient_key_id,
        allow_rotated=False,
        expected_fingerprint=expected_recipient_fingerprint,
    )
    recipient_pub_raw = recipient_pub.public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )

    ephemeral_priv = X25519PrivateKey.generate()
    ephemeral_pub_raw = ephemeral_priv.public_key().public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )
    shared_secret = ephemeral_priv.exchange(recipient_pub)

    aad = build_hybrid_aad(
        normalized["claim_id"],
        normalized["marga"],
        normalized["lokasi"],
        signer_key_id,
        recipient_key_id,
    )
    cek = derive_hybrid_cek(shared_secret, ephemeral_pub_raw, recipient_pub_raw, aad)

    inner_payload = {
        "schema_version": ENVELOPE_VERSION,
        "claim": normalized,
        "fingerprint": fingerprint_manifest,
        "signer_key_id": signer_key_id,
        "recipient_key_id": recipient_key_id,
    }
    ciphertext_packet = encrypt_bytes_aead(cek, canonicalize_json_bytes(inner_payload), aad)

    envelope: Dict[str, Any] = {
        "version": ENVELOPE_VERSION,
        "claim_id": normalized["claim_id"],
        "marga": normalized["marga"],
        "lokasi": normalized["lokasi"],
        "signer_key_id": signer_key_id,
        "signer_fingerprint": signer_record.fingerprint,
        "recipient_key_id": recipient_key_id,
        "recipient_fingerprint": recipient_record.fingerprint,
        "ephemeral_public_key_hex": ephemeral_pub_raw.hex(),
        "ciphertext_packet_hex": ciphertext_packet.hex(),
        "signature_hex": "",
    }
    signature_bytes = signer_priv.sign(_canonical_signing_payload(envelope))
    envelope["signature_hex"] = signature_bytes.hex()
    return envelope


def verify_envelope_signature_only(
    envelope: Dict[str, Any],
    registry: TrustedKeyRegistry,
    *,
    expected_signer_fingerprint: str | None = None,
    allow_rotated_signer: bool = True,
) -> Dict[str, Any]:
    """Memverifikasi tanda tangan Ed25519 secara publik tanpa membuka ciphertext rahasia.

    Bersifat gagal tertutup (*fail-closed*): melempar `KeyRevokedError`, `UntrustedKeyError`,
    `ValueError`, atau `InvalidSignature` jika ada 1 bit pun yang tidak sah.
    """
    _validate_envelope_shape(envelope)
    signer_key_id = str(envelope["signer_key_id"])
    signer_record = registry.get_record(signer_key_id)

    expected_fp = expected_signer_fingerprint or str(envelope["signer_fingerprint"])
    signer_pub = registry.get_ed25519_public_key(
        signer_key_id,
        allow_rotated=allow_rotated_signer,
        expected_fingerprint=expected_fp,
    )
    if signer_record.fingerprint != str(envelope["signer_fingerprint"]):
        raise InvalidSignature("Fingerprint penanda tangan di amplop tidak cocok dengan registri.")

    signature_bytes = bytes.fromhex(str(envelope["signature_hex"]))
    signer_pub.verify(signature_bytes, _canonical_signing_payload(envelope))

    return {
        "valid": True,
        "signer_key_id": signer_key_id,
        "signer_fingerprint": signer_record.fingerprint,
        "signer_owner": signer_record.owner_id,
        "signer_role": signer_record.role,
    }


def verify_and_open_claim_envelope(
    envelope: Dict[str, Any],
    recipient_key_id: str,
    key_manager: AsymmetricKeyLifecycleManager,
    registry: TrustedKeyRegistry,
    *,
    expected_claim_id: str,
    expected_marga: str,
    expected_lokasi: str,
    expected_signer_fingerprint: str | None = None,
    allow_rotated_signer: bool = True,
    raw_document_bytes: bytes | None = None,
) -> Dict[str, Any]:
    """Memverifikasi tanda tangan Ed25519 terlebih dahulu, lalu mendekripsi amplop X25519+AEAD."""
    sig_info = verify_envelope_signature_only(
        envelope,
        registry,
        expected_signer_fingerprint=expected_signer_fingerprint,
        allow_rotated_signer=allow_rotated_signer,
    )

    if envelope["recipient_key_id"] != recipient_key_id:
        raise ValueError(
            f"Amplop ditujukan untuk '{envelope['recipient_key_id']}', bukan '{recipient_key_id}'."
        )
    if (
        envelope["claim_id"] != expected_claim_id
        or envelope["marga"] != expected_marga
        or envelope["lokasi"] != expected_lokasi
    ):
        raise ValueError(
            "Konteks klaim pada amplop tidak cocok dengan konteks yang diharapkan (indikasi pertukaran paket)!"
        )

    recipient_record = registry.get_record(recipient_key_id)
    recipient_priv = key_manager.load_x25519_private_key(recipient_key_id, allow_rotated=True)
    recipient_pub_raw = bytes.fromhex(recipient_record.public_key_hex)

    ephemeral_pub_raw = bytes.fromhex(str(envelope["ephemeral_public_key_hex"]))
    ephemeral_pub = X25519PublicKey.from_public_bytes(ephemeral_pub_raw)
    shared_secret = recipient_priv.exchange(ephemeral_pub)

    aad = build_hybrid_aad(
        expected_claim_id,
        expected_marga,
        expected_lokasi,
        str(envelope["signer_key_id"]),
        recipient_key_id,
    )
    cek = derive_hybrid_cek(shared_secret, ephemeral_pub_raw, recipient_pub_raw, aad)

    ciphertext_packet = bytes.fromhex(str(envelope["ciphertext_packet_hex"]))
    decrypted_bytes = decrypt_bytes_aead(cek, ciphertext_packet, aad)
    inner = json.loads(decrypted_bytes.decode("utf-8"))

    fp = dict(inner["fingerprint"])
    recorded_manifest_hash = fp.pop("manifest_hash", "")
    manifest_serialized = json.dumps(fp, sort_keys=True).encode("utf-8")
    if not verify_hash(manifest_serialized, recorded_manifest_hash):
        raise InvalidTag("Integritas manifes sidik jari Tugas 1 rusak!")

    if raw_document_bytes is not None:
        if not verify_hash(raw_document_bytes, fp.get("content_sha256", "")):
            raise InvalidTag("Berkas bukti fisik tidak cocok dengan digest SHA-256 pada amplop!")

    return {
        "claim": inner["claim"],
        "fingerprint": inner["fingerprint"],
        "verification": {
            "signature_valid": True,
            "signer_key_id": sig_info["signer_key_id"],
            "signer_fingerprint": sig_info["signer_fingerprint"],
            "recipient_key_id": recipient_key_id,
            "non_repudiation": True,
        },
    }
