"use server";

import { z } from "zod";
import { revalidatePath, revalidateTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { KATEGORI, skemaItemDasar } from "@/lib/skema";
import { buatItemMilik, hapusItemMilik } from "@/lib/layanan/item";

export type StatusAksi = { pesan?: string; sukses?: boolean };

const IdItem = z.coerce.number().int().positive();

const SkemaFormDasbor = skemaItemDasar.extend({
  kategori: z.enum(KATEGORI, { error: "Kategori wilayah ulayat tidak valid" }),
  luasHektar: z.coerce
    .number({ error: "Luas hektar harus berupa angka" })
    .positive("Luas hektar harus lebih dari 0")
    .max(100000, "Luas hektar maksimal 100.000"),
});

// Urutan wajib Modul 10: 1. sesi -> 2. izin/validasi -> 3. mutasi dengan kueri berkepemilikan
export async function hapusItem(
  _s: StatusAksi,
  fd: FormData,
): Promise<StatusAksi> {
  const p = await ambilSesi(); // 1. sesi dari DAL
  if (!p) return { pesan: "Silakan masuk terlebih dahulu." };

  const id = IdItem.safeParse(fd.get("id")); // 2. validasi
  if (!id.success) return { pesan: "ID item tidak valid." };

  const terhapus = await hapusItemMilik(p, id.data); // 3. kepemilikan di klausa where
  if (!terhapus) return { pesan: "Item tidak ditemukan." };

  revalidateTag("item", "max");
  revalidatePath("/dasbor");
  revalidatePath("/katalog");
  return { pesan: "Item dihapus.", sukses: true };
}

export async function buatItem(
  _s: StatusAksi,
  fd: FormData,
): Promise<StatusAksi> {
  const p = await ambilSesi(); // 1. sesi dari DAL
  if (!p) return { pesan: "Silakan masuk terlebih dahulu." };

  if (!boleh(p, "item:buat")) return { pesan: "Akses ditolak." }; // 2. matriks RBAC

  const h = SkemaFormDasbor.safeParse(Object.fromEntries(fd)); // 3. validasi tanpa pemilikId
  if (!h.success) return { pesan: "Periksa kembali isian formulir." };

  try {
    await buatItemMilik(p, { ...h.data, tersedia: true }); // 4. pemilikId dari sesi p.id
  } catch (e: unknown) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    ) {
      return { pesan: "Judul wilayah ulayat sudah terdaftar." };
    }
    throw e;
  }

  revalidateTag("item", "max");
  revalidatePath("/dasbor");
  revalidatePath("/katalog");
  return { pesan: "Item tersimpan.", sukses: true };
}
