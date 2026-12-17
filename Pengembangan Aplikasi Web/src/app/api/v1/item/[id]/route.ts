import { revalidateTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ambilSesi } from "@/lib/dal";
import { cakupanItem } from "@/lib/otorisasi";
import { hapusItemMilik, ubahItemMilik } from "@/lib/layanan/item";
import { catatKejadian } from "@/lib/log-keamanan";
import { bacaId, bacaJson, galatValidasi, problem } from "@/lib/api/problem";
import { skemaItemUbah } from "@/lib/skema";

type Ctx = { params: Promise<{ id: string }> };

const belumMasuk = () =>
  problem(401, "Unauthorized", {
    detail: "Silakan masuk terlebih dahulu.",
  });

const idTidakSah = () =>
  problem(400, "Bad Request", {
    detail: "id harus bilangan bulat positif.",
  });

// Jawaban 404 yang sama untuk item tidak ada maupun item milik orang lain (anti-IDOR)
const tidakAda = () =>
  problem(404, "Not Found", {
    detail: "Item tidak ditemukan.",
  });

const judulDuplikat = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

// GET /api/v1/item/{id} (pembacaan detail arsip publik)
export async function GET(_request: Request, { params }: Ctx) {
  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  const item = await prisma.item.findUnique({ where: { id } });
  return item ? Response.json(item) : tidakAda();
}

// PATCH /api/v1/item/{id}: wajib sesi & klausa where dibatasi cakupanItem(p)
export async function PATCH(request: Request, { params }: Ctx) {
  const p = await ambilSesi();
  if (!p) {
    catatKejadian("akses_ditolak", {
      rute: "PATCH /api/v1/item/[id]",
      alasan: "tanpa_sesi",
    });
    return belumMasuk();
  }

  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  const body = await bacaJson(request);
  if (!body.ok) return body.res;

  const hasil = skemaItemUbah.safeParse(body.data);
  if (!hasil.success) return galatValidasi(hasil.error);

  try {
    const item = await ubahItemMilik(p, id, hasil.data);
    if (!item) {
      catatKejadian("akses_ditolak", {
        rute: "PATCH /api/v1/item/[id]",
        userId: p.id,
        itemId: id,
        alasan: "bukan_pemilik_atau_tidak_ada",
      });
      return tidakAda();
    }
    revalidateTag("item", "max");
    return Response.json(item);
  } catch (e: unknown) {
    if (judulDuplikat(e)) {
      return problem(409, "Conflict", {
        detail: "Judul wilayah ulayat sudah terdaftar pada item lain.",
      });
    }
    throw e;
  }
}

// DELETE /api/v1/item/{id}: wajib sesi & klausa where dibatasi cakupanItem(p)
export async function DELETE(_request: Request, { params }: Ctx) {
  const p = await ambilSesi();
  if (!p) {
    catatKejadian("akses_ditolak", {
      rute: "DELETE /api/v1/item/[id]",
      alasan: "tanpa_sesi",
    });
    return belumMasuk();
  }

  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  // Periksa cakupan kepemilikan lebih dulu agar item milik pengguna lain tetap dijawab 404
  const dalamCakupan = await prisma.item.findFirst({
    where: { id, ...cakupanItem(p) },
    select: { id: true },
  });
  if (!dalamCakupan) {
    catatKejadian("akses_ditolak", {
      rute: "DELETE /api/v1/item/[id]",
      userId: p.id,
      itemId: id,
      alasan: "bukan_pemilik_atau_tidak_ada",
    });
    return tidakAda();
  }

  const jumlahUlasan = await prisma.ulasan.count({ where: { itemId: id } });
  if (jumlahUlasan > 0) {
    return problem(409, "Conflict", {
      detail: `Item ${id} masih memiliki ${jumlahUlasan} ulasan.`,
    });
  }

  if (!(await hapusItemMilik(p, id))) {
    return tidakAda();
  }

  revalidateTag("item", "max");
  return new Response(null, { status: 204 });
}
