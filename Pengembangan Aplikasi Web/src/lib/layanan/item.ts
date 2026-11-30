import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";

// Data bersama: sama untuk semua pengunjung publik dan jarang berubah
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
