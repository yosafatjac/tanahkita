import { prisma } from "@/lib/prisma";
import type { Pengguna } from "@/lib/otorisasi";

export const A: Pengguna = { id: "uji-a", peran: "PENGGUNA" };
export const B: Pengguna = { id: "uji-b", peran: "PENGGUNA" };
export const VERIFIKATOR: Pengguna = {
  id: "uji-verifikator",
  peran: "VERIFIKATOR",
};
export const ADMIN: Pengguna = { id: "uji-admin", peran: "ADMIN" };

const akun = (p: Pengguna) => ({
  id: p.id,
  name: `Akun ${p.id}`,
  email: `${p.id}@contoh.test`,
  emailVerified: false,
  role: p.peran,
  createdAt: new Date(),
  updatedAt: new Date(),
});

// Hanya dijalankan pada basis data uji (produk_test via .env.test)
export async function buatDataUji() {
  await prisma.ulasan.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany({
    where: { email: { endsWith: "@contoh.test" } },
  });
  await prisma.user.createMany({
    data: [A, B, VERIFIKATOR, ADMIN].map(akun),
  });

  return prisma.item.create({
    data: {
      judul: "Hutan Adat Milik Pemohon A",
      kategori: "HutanAdat",
      distrik: "Kuala Kencana",
      luasHektar: 32.5,
      deskripsi: "Data wilayah ulayat sintetis milik Pengguna A.",
      tersedia: true,
      pemilikId: A.id,
    },
  });
}
