"""Skenario Pengujian Otomatis Tugas 3 Kriptografi TanahKita (Tag: v0.3).

Memenuhi Rubrik R3 (100 Poin):
- A1 (20 poin): Mekanisme kunci publik Ed25519 (RFC 8032 / FIPS 186-5) + X25519 (RFC 7748) +
  HKDF-SHA256 (RFC 5869) + AES-256-GCM terintegrasi alur utama dan gagal tertutup (fail-closed).
- A2 (10 poin): Verifikasi keaslian kunci publik (SHA-256 fingerprint pinning pada TrustedKeyRegistry).
- A3 (20 poin): >= 5 skenario alur utama lulus, >= 2 uji negatif (tanda tangan palsu, kunci salah,
  tampering ciphertext/dokumen, pertukaran konteks, penolakan penerima salah), dapat diulang.
- B3 (15 poin): Siklus hidup kunci lengkap (pembangkitan, penyimpanan luar repo 0600, rotasi,
  pencabutan, pemusnahan) serta penanganan kunci bocor (*key compromise*) teruji otomatis.
- B4 (10 poin): Bukti manfaat bagi pengguna (sebelum vs sesudah fitur: menutup keterbatasan K2).
"""

from __future__ import annotations

import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

# Tambahkan Kriptografi/src ke sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "src")))

from asymmetric_keys import (
    AsymmetricKeyLifecycleManager,
    KeyRegistryError,
    KeyRevokedError,
    KeyStorageError,
    TrustedKeyRegistry,
    UntrustedKeyError,
)
from hmac_chain import AuthenticatedLandRecordChain
from hybrid_envelope import (
    seal_and_sign_claim_envelope,
    verify_and_open_claim_envelope,
    verify_envelope_signature_only,
)
from key_manager import derive_hmac_key, ensure_external_master_key


SAMPLE_CLAIM = {
    "claim_id": "TK-2026-0001",
    "marga": "Marga Magal (Sintetis)",
    "lokasi": "Distrik Kuala Kencana, Mimika",
    "luas_hektar": 124.5,
    "action": "VERIFIKASI_TETUA_ADAT",
    "timestamp": "2026-12-18T02:00:00Z",
    "catatan_batas": "Sungai Iwaka di sisi barat hingga batu keramat sagu di sisi timur.",
}
SAMPLE_DOCUMENT = (
    b"BERITA ACARA MUSYAWARAH ADAT SINTETIS MIMIKA\n"
    b"Marga Magal | Koordinat Patok Simulasi: -4.4801, 136.8820\n"
)


class TestTanahKitaTugas3(unittest.TestCase):
    """Suite 13 skenario uji otomatis Tugas 3 (Ed25519 + X25519 + Siklus Hidup Kunci)."""

    def _setup_environment(self, keystore_dir: Path):
        registry = TrustedKeyRegistry()
        manager = AsymmetricKeyLifecycleManager(keystore_dir, registry)
        tetua_pub, tetua_priv_path = manager.generate_ed25519_keypair(
            owner_id="tetua.magal@contoh.test",
            role="Tetua Adat (Penandatangan)",
            key_id="ed25519-tetua-magal-v1",
        )
        verif_pub, verif_priv_path = manager.generate_x25519_keypair(
            owner_id="verifikator.adat@contoh.test",
            role="Verifikator BPN/Adat (Penerima Arsip)",
            key_id="x25519-verifikator-mimika-v1",
        )
        return registry, manager, tetua_pub, tetua_priv_path, verif_pub, verif_priv_path

    def test_01_end_to_end_hybrid_seal_sign_verify_open_positive(self):
        """[A1/A3 Positif] Alur utama terintegrasi T1->T2->T3 lulus pulang-pergi nirsangkal."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub, _, verif_pub, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            envelope = seal_and_sign_claim_envelope(
                claim_payload=SAMPLE_CLAIM,
                raw_document_bytes=SAMPLE_DOCUMENT,
                signer_key_id=tetua_pub.key_id,
                recipient_key_id=verif_pub.key_id,
                key_manager=manager,
                registry=registry,
                expected_recipient_fingerprint=verif_pub.fingerprint,
            )

            opened = verify_and_open_claim_envelope(
                envelope=envelope,
                recipient_key_id=verif_pub.key_id,
                key_manager=manager,
                registry=registry,
                expected_claim_id="TK-2026-0001",
                expected_marga="Marga Magal (Sintetis)",
                expected_lokasi="Distrik Kuala Kencana, Mimika",
                expected_signer_fingerprint=tetua_pub.fingerprint,
                raw_document_bytes=SAMPLE_DOCUMENT,
            )
            self.assertEqual(opened["claim"]["claim_id"], "TK-2026-0001")
            self.assertEqual(opened["claim"]["luas_hektar"], 124.5)
            self.assertTrue(opened["verification"]["signature_valid"])
            self.assertTrue(opened["verification"]["non_repudiation"])
            self.assertEqual(opened["verification"]["signer_fingerprint"], tetua_pub.fingerprint)

    def test_02_public_key_authenticity_fingerprint_pinning(self):
        """[A2] Verifikasi keaslian kunci publik via SHA-256 fingerprint pinning & tolak kunci asing."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, _, tetua_pub, _, _, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            verified = registry.verify_public_key_authenticity(
                tetua_pub.key_id, tetua_pub.fingerprint
            )
            self.assertEqual(verified.key_id, tetua_pub.key_id)

            with self.assertRaises(UntrustedKeyError):
                registry.verify_public_key_authenticity(
                    tetua_pub.key_id, "SHA256:" + ("0" * 64)
                )

            with self.assertRaises(UntrustedKeyError):
                registry.verify_public_key_authenticity(
                    "ed25519-penyerang-palsu", tetua_pub.fingerprint
                )

    def test_03_negative_forged_signature_rejected(self):
        """[A3 Negatif 1] Pemalsuan 1-bit pada tanda tangan Ed25519 ditolak fail-closed."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub, _, verif_pub, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            envelope = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )

            sig_bytes = bytearray.fromhex(envelope["signature_hex"])
            sig_bytes[10] ^= 0x01
            envelope["signature_hex"] = bytes(sig_bytes).hex()

            with self.assertRaises(InvalidSignature):
                verify_and_open_claim_envelope(
                    envelope,
                    verif_pub.key_id,
                    manager,
                    registry,
                    expected_claim_id="TK-2026-0001",
                    expected_marga="Marga Magal (Sintetis)",
                    expected_lokasi="Distrik Kuala Kencana, Mimika",
                )

    def test_04_negative_wrong_public_key_impersonation_rejected(self):
        """[A3 Negatif 2] Penyamaran memakai kunci privat penyerang sementara mengklaim kunci Tetua Adat ditolak."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub, _, verif_pub, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            envelope = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )

            # Penyerang membangkitkan kunci Ed25519 sendiri dan menimpa signature_hex
            attacker_priv = Ed25519PrivateKey.generate()
            from hybrid_envelope import _canonical_signing_payload

            envelope["signature_hex"] = attacker_priv.sign(
                _canonical_signing_payload(envelope)
            ).hex()

            with self.assertRaises(InvalidSignature):
                verify_envelope_signature_only(
                    envelope,
                    registry,
                    expected_signer_fingerprint=tetua_pub.fingerprint,
                )

    def test_05_negative_tampered_ciphertext_or_header_rejected(self):
        """[A3 Negatif 3] Modifikasi 1-bit pada ciphertext atau ephemeral key ditolak sebelum dekripsi."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub, _, verif_pub, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            base_env = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )

            tampered_ct = dict(base_env)
            ct_bytes = bytearray.fromhex(tampered_ct["ciphertext_packet_hex"])
            ct_bytes[20] ^= 0x80
            tampered_ct["ciphertext_packet_hex"] = bytes(ct_bytes).hex()

            with self.assertRaises(InvalidSignature):
                verify_and_open_claim_envelope(
                    tampered_ct,
                    verif_pub.key_id,
                    manager,
                    registry,
                    expected_claim_id="TK-2026-0001",
                    expected_marga="Marga Magal (Sintetis)",
                    expected_lokasi="Distrik Kuala Kencana, Mimika",
                )

            tampered_eph = dict(base_env)
            eph_bytes = bytearray.fromhex(tampered_eph["ephemeral_public_key_hex"])
            eph_bytes[0] ^= 0x01
            tampered_eph["ephemeral_public_key_hex"] = bytes(eph_bytes).hex()

            with self.assertRaises(InvalidSignature):
                verify_and_open_claim_envelope(
                    tampered_eph,
                    verif_pub.key_id,
                    manager,
                    registry,
                    expected_claim_id="TK-2026-0001",
                    expected_marga="Marga Magal (Sintetis)",
                    expected_lokasi="Distrik Kuala Kencana, Mimika",
                )

    def test_06_negative_wrong_recipient_cannot_decrypt_while_public_can_verify(self):
        """[A1/A3] Pihak ketiga bisa verifikasi tanda tangan publik tanpa bisa mendekripsi rahasia."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub, _, verif_pub, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            other_pub, _ = manager.generate_x25519_keypair(
                owner_id="pihak.lain@contoh.test",
                role="Verifikator Wilayah Lain",
                key_id="x25519-verifikator-lain-v1",
            )
            envelope = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )

            # Audit publik bisa memverifikasi keabsahan tanda tangan Tetua Adat tanpa kunci privat dekripsi
            sig_status = verify_envelope_signature_only(envelope, registry)
            self.assertTrue(sig_status["valid"])
            self.assertEqual(sig_status["signer_owner"], "tetua.magal@contoh.test")

            # Penerima salah ditolak secara fail-closed saat mencoba membuka amplop
            with self.assertRaises(ValueError):
                verify_and_open_claim_envelope(
                    envelope,
                    other_pub.key_id,
                    manager,
                    registry,
                    expected_claim_id="TK-2026-0001",
                    expected_marga="Marga Magal (Sintetis)",
                    expected_lokasi="Distrik Kuala Kencana, Mimika",
                )

    def test_07_negative_context_swap_aad_rejected(self):
        """[A3 Negatif 4] Pemindahan amplop sah ke konteks klaim/marga lain ditolak fail-closed."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub, _, verif_pub, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            envelope = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )

            with self.assertRaises(ValueError):
                verify_and_open_claim_envelope(
                    envelope,
                    verif_pub.key_id,
                    manager,
                    registry,
                    expected_claim_id="TK-2026-0002",
                    expected_marga="Marga Beanal (Sintetis)",
                    expected_lokasi="Distrik Tembagapura, Mimika",
                )

    def test_08_ephemeral_x25519_forward_secrecy_uniqueness(self):
        """[A1 Parameter] Enkripsi ulang payload identik menghasilkan kunci ephemeral X25519 berbeda."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub, _, verif_pub, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            env1 = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )
            env2 = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )
            self.assertNotEqual(env1["ephemeral_public_key_hex"], env2["ephemeral_public_key_hex"])
            self.assertNotEqual(env1["ciphertext_packet_hex"], env2["ciphertext_packet_hex"])

    def test_09_lifecycle_external_storage_and_strict_permissions(self):
        """[B3 Siklus Hidup] Kunci privat disimpan di luar repo berizin 0600; izin longgar/dalam repo ditolak."""
        repo_root = Path(__file__).resolve().parents[2]
        registry = TrustedKeyRegistry()
        with self.assertRaises(KeyStorageError):
            AsymmetricKeyLifecycleManager(repo_root / "Kriptografi" / "bad_keys", registry)

        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub, tetua_priv_path, _, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            mode = stat.S_IMODE(os.stat(tetua_priv_path).st_mode)
            self.assertEqual(mode, 0o600)

            os.chmod(tetua_priv_path, 0o644)
            with self.assertRaises(KeyStorageError):
                manager.load_ed25519_private_key(tetua_pub.key_id)

    def test_10_lifecycle_key_rotation_history_and_new_signing(self):
        """[B3 Siklus Hidup] Rotasi kunci: kunci lama masih memverifikasi arsip historis, tidak bisa menandatangani baru."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub_v1, _, verif_pub, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            historical_env = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub_v1.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )

            tetua_pub_v2, _ = manager.rotate_signing_key(
                tetua_pub_v1.key_id, "ed25519-tetua-magal-v2"
            )
            self.assertEqual(registry.get_record(tetua_pub_v1.key_id).status, "ROTATED")
            self.assertEqual(tetua_pub_v2.status, "ACTIVE")

            # Arsip historis masih dapat diverifikasi oleh verifikator
            opened_old = verify_and_open_claim_envelope(
                historical_env,
                verif_pub.key_id,
                manager,
                registry,
                expected_claim_id="TK-2026-0001",
                expected_marga="Marga Magal (Sintetis)",
                expected_lokasi="Distrik Kuala Kencana, Mimika",
            )
            self.assertTrue(opened_old["verification"]["signature_valid"])

            # Kunci lama yang sudah dirotasi ditolak untuk tanda tangan baru
            with self.assertRaises(KeyRegistryError):
                seal_and_sign_claim_envelope(
                    SAMPLE_CLAIM,
                    SAMPLE_DOCUMENT,
                    tetua_pub_v1.key_id,
                    verif_pub.key_id,
                    manager,
                    registry,
                )

            # Kunci baru langsung aktif menandatangani klaim baru
            new_env = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub_v2.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )
            self.assertTrue(verify_envelope_signature_only(new_env, registry)["valid"])

    def test_11_lifecycle_key_compromise_revocation_destruction_replacement(self):
        """[B3 Penanganan Kunci Bocor] Pencabutan darurat -> pemusnahan berkas privat -> penggantian kunci."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub_v1, tetua_priv_path, verif_pub, _ = (
                self._setup_environment(Path(tmpdir) / "keystore")
            )
            compromised_env = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub_v1.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )

            revoked_rec, replacement_rec, replacement_path = manager.handle_key_compromise(
                compromised_key_id=tetua_pub_v1.key_id,
                replacement_key_id="ed25519-tetua-magal-emergency-v2",
                reason="PERANGKAT_TETUA_ADAT_HILANG",
            )
            self.assertEqual(revoked_rec.status, "REVOKED")
            self.assertIsNotNone(revoked_rec.revoked_at)
            self.assertFalse(tetua_priv_path.exists())
            self.assertTrue(replacement_path.exists())
            self.assertEqual(replacement_rec.status, "ACTIVE")

            # Baik verifikasi maupun tanda tangan baru dengan kunci terciderai wajib gagal (KeyRevokedError)
            with self.assertRaises(KeyRevokedError):
                verify_envelope_signature_only(compromised_env, registry)

            with self.assertRaises(KeyRevokedError):
                manager.load_ed25519_private_key(tetua_pub_v1.key_id)

            # Pengesahan baru menggunakan kunci pengganti berjalan lancar
            recovered_env = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                replacement_rec.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )
            opened = verify_and_open_claim_envelope(
                recovered_env,
                verif_pub.key_id,
                manager,
                registry,
                expected_claim_id="TK-2026-0001",
                expected_marga="Marga Magal (Sintetis)",
                expected_lokasi="Distrik Kuala Kencana, Mimika",
            )
            self.assertEqual(opened["verification"]["signer_key_id"], replacement_rec.key_id)

    def test_12_benefit_before_vs_after_closes_k2_non_repudiation(self):
        """[B4 Manfaat Pengguna] Sebelum (v0.2 HMAC server) vs Sesudah (v0.3 Ed25519+X25519 nirsangkal)."""
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            master_key, _ = ensure_external_master_key(tmp_path / "master.key")
            server_hmac_key = derive_hmac_key(master_key)

            # SEBELUM FITUR (v0.2): Server pemegang hmac_key dapat mengubah marga & memalsukan tag HMAC valid
            chain = AuthenticatedLandRecordChain(server_hmac_key)
            chain.add_authenticated_record(
                server_hmac_key,
                "2026-12-18T02:00:00Z",
                "TK-2026-0001",
                "Marga Magal (Asli)",
                "Kuala Kencana",
                "VERIFIKASI_TETUA_ADAT",
                "a" * 64,
            )
            chain.records[1].marga = "Marga Palsu (Dimodifikasi Admin Server)"
            chain.records[1].block_hash = chain.records[1].calculate_hash()
            from hmac_chain import compute_record_hmac

            chain.tags[1] = compute_record_hmac(server_hmac_key, chain.tags[0], chain.records[1])
            before_ok, _, _ = chain.verify_authenticated_chain(server_hmac_key)
            self.assertTrue(before_ok)  # Kelemahan K2: tidak ada nirsangkal

            # SESUDAH FITUR (v0.3): Admin server TIDAK memegang Ed25519 private key Tetua Adat
            registry, manager, tetua_pub, _, verif_pub, _ = self._setup_environment(
                tmp_path / "keystore"
            )
            envelope = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )

            # Jika admin server mencoba mengubah marga pada amplop, tanda tangan Ed25519 langsung gagal
            tampered_env = dict(envelope)
            tampered_env["marga"] = "Marga Palsu (Dimodifikasi Admin Server)"
            with self.assertRaises(InvalidSignature):
                verify_envelope_signature_only(tampered_env, registry)

    def test_13_negative_document_tamper_breaks_tugas1_hash_link(self):
        """[A1/A3 Negatif 5] Perubahan 1 byte dokumen bukti fisik terdeteksi lewat sidik jari Tugas 1."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registry, manager, tetua_pub, _, verif_pub, _ = self._setup_environment(
                Path(tmpdir) / "keystore"
            )
            envelope = seal_and_sign_claim_envelope(
                SAMPLE_CLAIM,
                SAMPLE_DOCUMENT,
                tetua_pub.key_id,
                verif_pub.key_id,
                manager,
                registry,
            )

            altered_doc = SAMPLE_DOCUMENT.replace(b"-4.4801", b"-4.4802")
            with self.assertRaises(InvalidTag):
                verify_and_open_claim_envelope(
                    envelope,
                    verif_pub.key_id,
                    manager,
                    registry,
                    expected_claim_id="TK-2026-0001",
                    expected_marga="Marga Magal (Sintetis)",
                    expected_lokasi="Distrik Kuala Kencana, Mimika",
                    raw_document_bytes=altered_doc,
                )


if __name__ == "__main__":
    unittest.main()
