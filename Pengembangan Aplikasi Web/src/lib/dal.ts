import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import type { Pengguna, Peran } from "@/lib/otorisasi";

// Nilai peran kosong atau tak dikenal selalu dipetakan ke hak paling kecil (PENGGUNA)
function petakanPeran(role?: string | null): Peran {
  if (role === "ADMIN") return "ADMIN";
  if (role === "VERIFIKATOR") return "VERIFIKATOR";
  return "PENGGUNA";
}

export const ambilSesi = cache(async (): Promise<Pengguna | null> => {
  const sesi = await auth.api.getSession({ headers: await headers() });
  if (!sesi) return null;
  return {
    id: sesi.user.id,
    peran: petakanPeran(sesi.user.role),
    nama: sesi.user.name,
    email: sesi.user.email,
  };
});

// Untuk halaman terlindungi: tanpa sesi sah langsung dialihkan ke /masuk
export async function sesiWajib(): Promise<Pengguna> {
  const p = await ambilSesi();
  if (!p) redirect("/masuk");
  return p;
}
