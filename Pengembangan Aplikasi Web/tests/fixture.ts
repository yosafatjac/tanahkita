import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Kategori } from "@/generated/prisma/client";
import type { Peran, Pengguna } from "@/lib/otorisasi";

// Instansi Prisma langsung (tanpa "server-only" agar aman dipakai oleh tsx prisma/seed-uji.ts dan Vitest)
const dbUrl = process.env.DATABASE_URL ?? "";
if (!dbUrl.includes("_uji")) {
  throw new Error("DATABASE_URL pada fixture bukan basis data uji (_uji). Periksa .env.test.");
}

export const prismaUji = new PrismaClient({
  adapter: new PrismaPg({ connectionString: dbUrl }),
});

// Instansi auth khusus fixture/seed tanpa "server-only" atau nextCookies()
const authUji = betterAuth({
  database: prismaAdapter(prismaUji, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  user: {
    additionalFields: {
      role: {
        type: ["PENGGUNA", "VERIFIKATOR", "ADMIN"],
        required: false,
        defaultValue: "PENGGUNA",
        input: false,
      },
    },
  },
});

export async function bersihkanDb() {
  const urlAktif = process.env.DATABASE_URL ?? "";
  if (!urlAktif.includes("_uji")) {
    throw new Error("bersihkanDb ditolak: DATABASE_URL bukan basis data _uji.");
  }
  await prismaUji.ulasan.deleteMany();
  await prismaUji.item.deleteMany();
  await prismaUji.session.deleteMany();
  await prismaUji.account.deleteMany();
  await prismaUji.verification.deleteMany();
  await prismaUji.user.deleteMany();
}

export async function buatAkunUji(
  nama: string,
  peran: Peran = "PENGGUNA",
): Promise<Pengguna & { email: string; name: string }> {
  const email = `${nama}@uji.local`;
  const password = process.env.SANDI_UJI ?? "SandiUjiTanahKita2026!";

  const hasil = await authUji.api.signUpEmail({
    body: {
      name: nama,
      email,
      password,
    },
  });

  if (peran !== "PENGGUNA") {
    await prismaUji.user.update({
      where: { id: hasil.user.id },
      data: { role: peran },
    });
  }

  return {
    id: hasil.user.id,
    name: hasil.user.name,
    email: hasil.user.email,
    peran,
  };
}

export async function buatItemUji(
  pemilikId: string,
  judul: string,
  kategori: Kategori = "HutanAdat",
  id?: number,
) {
  return prismaUji.item.create({
    data: {
      ...(id !== undefined ? { id } : {}),
      judul,
      kategori,
      distrik: "Kuala Kencana",
      luasHektar: 25.0,
      deskripsi: "Data sintetis untuk pengujian otomatis TanahKita.",
      tersedia: true,
      pemilikId,
    },
  });
}
