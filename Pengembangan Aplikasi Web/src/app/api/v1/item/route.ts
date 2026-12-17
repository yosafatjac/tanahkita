import { revalidateTag } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { buatItemMilik } from "@/lib/layanan/item";
import { catatKejadian, deteksiPolaMencurigakan } from "@/lib/log-keamanan";
import { bacaJson, galatValidasi, problem } from "@/lib/api/problem";
import { skemaItemBaru, skemaKueriItem } from "@/lib/skema";

// GET /api/v1/item?halaman=1&batas=10&kategori=HutanAdat&q=... (publik)
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const kueri = skemaKueriItem.safeParse(Object.fromEntries(searchParams));
  if (!kueri.success) {
    return problem(400, "Bad Request", {
      detail: "Parameter kueri tidak valid.",
      errors: z.flattenError(kueri.error).fieldErrors,
    });
  }

  const { halaman, batas, kategori, q } = kueri.data;
  if (q && deteksiPolaMencurigakan(q)) {
    catatKejadian("pencarian_mencurigakan", {
      rute: "GET /api/v1/item",
      panjang: q.length,
    });
  }

  const where: Prisma.ItemWhereInput = {};
  if (kategori) {
    where.kategori = kategori;
  }
  if (q) {
    where.OR = [
      { judul: { contains: q, mode: "insensitive" } },
      { deskripsi: { contains: q, mode: "insensitive" } },
      { distrik: { contains: q, mode: "insensitive" } },
    ];
  }

  const [data, total] = await prisma.$transaction([
    prisma.item.findMany({
      where,
      orderBy: { id: "asc" },
      skip: (halaman - 1) * batas,
      take: batas,
    }),
    prisma.item.count({ where }),
  ]);

  return Response.json({ data, meta: { halaman, batas, total } });
}

// POST /api/v1/item (wajib sesi & izin item:buat; pemilikId diikat dari sesi DAL)
export async function POST(request: Request) {
  const p = await ambilSesi();
  if (!p) {
    catatKejadian("akses_ditolak", {
      rute: "POST /api/v1/item",
      alasan: "tanpa_sesi",
    });
    return problem(401, "Unauthorized", {
      detail: "Silakan masuk terlebih dahulu.",
    });
  }
  if (!boleh(p, "item:buat")) {
    catatKejadian("akses_ditolak", {
      rute: "POST /api/v1/item",
      userId: p.id,
      peran: p.peran,
      alasan: "izin_ditolak",
    });
    return problem(403, "Forbidden", {
      detail: "Peran Anda tidak memiliki izin ini.",
    });
  }

  const body = await bacaJson(request);
  if (!body.ok) return body.res; // 400: body bukan JSON valid

  const hasil = skemaItemBaru.safeParse(body.data);
  if (!hasil.success) return galatValidasi(hasil.error); // 422: gagal validasi Zod

  try {
    const item = await buatItemMilik(p, hasil.data);
    revalidateTag("item", "max");
    return Response.json(item, {
      status: 201,
      headers: { Location: `/api/v1/item/${item.id}` },
    });
  } catch (e: unknown) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    ) {
      return problem(409, "Conflict", {
        detail: `Item dengan judul "${hasil.data.judul}" sudah terdaftar.`,
      });
    }
    throw e;
  }
}
