import "server-only";
import { cookies, headers } from "next/headers";
import { auth } from "@/lib/auth";

const NAMA_COOKIE_SESI = "sesi";
const NAMA_COOKIE_ALIAS = "tanahkita_sesi_tetua";
const DELAPAN_JAM = 60 * 60 * 8;

export interface DataSesi {
  id?: string;
  email: string;
  nama: string;
  peran: "Tetua Adat" | "Verifikator Adat" | "Pemohon Adat";
  marga: string;
  kedaluwarsa: number;
}

const g = globalThis as unknown as { sesiTiruan?: Map<string, DataSesi> };
const penyimpanan = (g.sesiTiruan ??= new Map<string, DataSesi>());

function kePeranAdat(
  role?: string | null,
): "Tetua Adat" | "Verifikator Adat" | "Pemohon Adat" {
  if (role === "ADMIN") return "Tetua Adat";
  if (role === "VERIFIKATOR") return "Verifikator Adat";
  return "Pemohon Adat";
}

export async function ambilSesi(): Promise<DataSesi | null> {
  // Utamakan sesi Better Auth dari basis data PostgreSQL (Modul 10)
  try {
    const sesiAuth = await auth.api.getSession({ headers: await headers() });
    if (sesiAuth) {
      return {
        id: sesiAuth.user.id,
        email: sesiAuth.user.email,
        nama: sesiAuth.user.name,
        peran: kePeranAdat(sesiAuth.user.role),
        marga: "Masyarakat Adat Mimika",
        kedaluwarsa: new Date(sesiAuth.session.expiresAt).getTime(),
      };
    }
  } catch {
    // Fallback bila dipanggil di luar konteks header standar
  }

  const cookieStore = await cookies();
  const id =
    cookieStore.get(NAMA_COOKIE_SESI)?.value ||
    cookieStore.get(NAMA_COOKIE_ALIAS)?.value;

  if (!id) return null;

  const sesi = penyimpanan.get(id);
  if (!sesi || sesi.kedaluwarsa < Date.now()) {
    if (sesi) penyimpanan.delete(id);
    return null;
  }

  return sesi;
}

export const bacaSesi = ambilSesi;

export async function buatSesi(
  data: Omit<DataSesi, "kedaluwarsa">,
): Promise<void> {
  const id = crypto.randomUUID();
  const sesiLengkap: DataSesi = {
    ...data,
    kedaluwarsa: Date.now() + DELAPAN_JAM * 1000,
  };

  penyimpanan.set(id, sesiLengkap);

  const cookieStore = await cookies();
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: DELAPAN_JAM,
  };

  cookieStore.set(NAMA_COOKIE_SESI, id, cookieOptions);
  cookieStore.set(NAMA_COOKIE_ALIAS, id, cookieOptions);
}

export async function hapusSesi(): Promise<void> {
  const cookieStore = await cookies();
  const id =
    cookieStore.get(NAMA_COOKIE_SESI)?.value ||
    cookieStore.get(NAMA_COOKIE_ALIAS)?.value;

  if (id) {
    penyimpanan.delete(id);
  }

  cookieStore.delete(NAMA_COOKIE_SESI);
  cookieStore.delete(NAMA_COOKIE_ALIAS);
}
