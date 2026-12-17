import "server-only";
import { appendFile } from "node:fs/promises";

export type JenisKejadianKeamanan =
  | "akses_ditolak"
  | "login_gagal"
  | "login_berhasil"
  | "daftar_gagal"
  | "validasi_gagal"
  | "pencarian_mencurigakan";

const POLA_KUNCI_RAHASIA = /pass|token|cookie|secret|auth|key/i;
const POLA_PENCARIAN_MENCURIGAKAN =
  /(?:'\s*or\s+1\s*=\s*1|--\s*$|;\s*drop\s+table|<script\b|onerror\s*=|onload\s*=)/i;

/**
 * Membersihkan properti sensitif dan membatasi panjang string agar log
 * terstruktur tidak pernah membocorkan kredensial atau muatan berlebih.
 */
function bersihkanDetail(
  detail: Record<string, unknown>,
): Record<string, unknown> {
  const bersih: Record<string, unknown> = {};
  for (const [kunci, nilai] of Object.entries(detail)) {
    if (POLA_KUNCI_RAHASIA.test(kunci)) {
      bersih[kunci] = "[REDACTED]";
      continue;
    }
    if (typeof nilai === "string") {
      bersih[kunci] = nilai.slice(0, 160);
    } else {
      bersih[kunci] = nilai;
    }
  }
  return bersih;
}

/**
 * Mendeteksi pola probing SQLi/XSS pada kata kunci pencarian untuk keperluan
 * logging keamanan (A09), tanpa menggantikan kueri terparameterisasi Prisma.
 */
export function deteksiPolaMencurigakan(input: string): boolean {
  return POLA_PENCARIAN_MENCURIGAKAN.test(input);
}

/**
 * Mencatat kejadian keamanan dalam format JSON satu baris (tanpa rahasia).
 * Bila `TANAHKITA_SECURITY_LOG_FILE` disetel, baris log juga ditulis ke berkas.
 */
export function catatKejadian(
  event: JenisKejadianKeamanan,
  detail: Record<string, unknown> = {},
): void {
  const payload = {
    waktu: new Date().toISOString(),
    layanan: "tanahkita-web",
    event,
    ...bersihkanDetail(detail),
  };
  const baris = JSON.stringify(payload);

  if (event === "login_berhasil") {
    console.info(baris);
  } else {
    console.warn(baris);
  }

  const targetFile = process.env.TANAHKITA_SECURITY_LOG_FILE?.trim();
  if (targetFile) {
    void appendFile(targetFile, `${baris}\n`, "utf8").catch(() => {
      // Abaikan galat I/O berkas agar pencatatan log tidak memutus respons HTTP
    });
  }
}
