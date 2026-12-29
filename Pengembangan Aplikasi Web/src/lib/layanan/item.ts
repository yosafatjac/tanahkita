import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { cakupanItem, type Pengguna } from "@/lib/otorisasi";
import type { MasukanItemBaru, MasukanItemUbah } from "@/lib/skema";

// Data bersama (Modul 9): sama untuk semua pengunjung publik dan jarang berubah
export async function daftarItemPublik() {
  "use cache";
  cacheLife("hours");
  cacheTag("item");

  const items = await prisma.item.findMany({
    include: {
      ulasan: {
        orderBy: { dibuatPada: "desc" },
      },
    },
    orderBy: { id: "asc" },
  });

  // Waktu pengambilan ikut tersimpan sehingga perilaku cache dapat diamati
  return { items, diambilPada: new Date().toISOString() };
}

// Data berkepemilikan (Modul 10): klausa where selalu memuat cakupanItem(p)
export function daftarItemMilik(p: Pengguna) {
  return prisma.item.findMany({
    where: cakupanItem(p),
    select: {
      id: true,
      judul: true,
      kategori: true,
      distrik: true,
      luasHektar: true,
      tersedia: true,
      pemilikId: true,
    },
    orderBy: { id: "desc" },
  });
}

export function buatItemMilik(p: Pengguna, data: MasukanItemBaru) {
  // pemilikId selalu diisi dari sesi server (DAL), tidak pernah dari formulir/body
  return prisma.item.create({
    data: { ...data, pemilikId: p.id },
  });
}

export function ambilItemMilik(p: Pengguna, id: number) {
  return prisma.item.findFirst({
    where: { id, ...cakupanItem(p) },
  });
}

export async function ubahItemMilik(
  p: Pengguna,
  id: number,
  data: MasukanItemUbah,
) {
  const hasil = await prisma.item.updateMany({
    where: { id, ...cakupanItem(p) },
    data,
  });
  if (hasil.count === 0) return null;
  return prisma.item.findFirst({ where: { id, ...cakupanItem(p) } });
}

export async function hapusItemMilik(p: Pengguna, id: number) {
  const hasil = await prisma.item.deleteMany({
    where: { id, ...cakupanItem(p) },
  });
  return hasil.count > 0; // false: item tidak ada, atau bukan milik p
}
