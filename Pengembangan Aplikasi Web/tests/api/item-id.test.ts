import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn().mockResolvedValue({ id: "uji-modul9", peran: "ADMIN" }),
}));

import { revalidateTag } from "next/cache";
import { DELETE, GET, PATCH } from "@/app/api/v1/item/[id]/route";
import { GET as GET_ULASAN } from "@/app/api/v1/item/[id]/ulasan/route";
import { prisma } from "@/lib/prisma";

const req = (id: string, init?: RequestInit) =>
  new Request(`http://localhost/api/v1/item/${id}`, init);

const reqUlasan = (id: string) =>
  new Request(`http://localhost/api/v1/item/${id}/ulasan`);

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const jsonPatch = (body: unknown): RequestInit => ({
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

let id = "";

beforeEach(async () => {
  await prisma.ulasan.deleteMany();
  await prisma.item.deleteMany();
  const item = await prisma.item.create({
    data: {
      judul: "Pesisir Ulayat Uji Dinamis",
      kategori: "PesisirUlayat",
      distrik: "Mimika Barat",
      luasHektar: 25.0,
      deskripsi: "Data uji sintetis untuk rute dinamis.",
      tersedia: true,
    },
  });
  id = String(item.id);
});

describe("/api/v1/item/{id} dan /api/v1/item/{id}/ulasan", () => {
  it("GET 200 untuk item yang ada", async () => {
    const res = await GET(req(id), ctx(id));
    expect(res.status).toBe(200);
    expect((await res.json()).judul).toBe("Pesisir Ulayat Uji Dinamis");
  });

  it("GET 404 untuk item yang tidak ada", async () => {
    const res = await GET(req("999999"), ctx("999999"));
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toContain(
      "application/problem+json",
    );
  });

  it("GET 400 untuk id bukan bilangan bulat positif", async () => {
    const res = await GET(req("abc"), ctx("abc"));
    expect(res.status).toBe(400);
    expect(res.headers.get("Content-Type")).toContain(
      "application/problem+json",
    );
  });

  it("PATCH 200 memperbarui sebagian field dan menandai cache basi", async () => {
    const res = await PATCH(req(id, jsonPatch({ tersedia: false })), ctx(id));
    expect(res.status).toBe(200);
    expect((await res.json()).tersedia).toBe(false);
    expect(revalidateTag).toHaveBeenCalledWith("item", "max");
  });

  it("PATCH 422 untuk body kosong {} atau judul kosong", async () => {
    const resKosong = await PATCH(req(id, jsonPatch({})), ctx(id));
    expect(resKosong.status).toBe(422);

    const resJudul = await PATCH(req(id, jsonPatch({ judul: "" })), ctx(id));
    expect(resJudul.status).toBe(422);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("DELETE 204 menghapus item tanpa relasi, lalu DELETE/GET ulang 404", async () => {
    const resDel = await DELETE(req(id, { method: "DELETE" }), ctx(id));
    expect(resDel.status).toBe(204);
    expect(revalidateTag).toHaveBeenCalledWith("item", "max");

    const resDelUlang = await DELETE(req(id, { method: "DELETE" }), ctx(id));
    expect(resDelUlang.status).toBe(404);

    const resGet = await GET(req(id), ctx(id));
    expect(resGet.status).toBe(404);
  });

  it("DELETE 409 bila item masih memiliki ulasan berelasi", async () => {
    await prisma.ulasan.create({
      data: {
        itemId: Number(id),
        nama: "Saksi Uji Sintetis",
        nilai: 5,
        komentar: "Kesaksian batas alam untuk pengujian konflik 409.",
      },
    });

    const res = await DELETE(req(id, { method: "DELETE" }), ctx(id));
    expect(res.status).toBe(409);
    expect(res.headers.get("Content-Type")).toContain(
      "application/problem+json",
    );
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("GET /ulasan 200 mengembalikan daftar ulasan milik item", async () => {
    await prisma.ulasan.create({
      data: {
        itemId: Number(id),
        nama: "Tetua Uji",
        nilai: 5,
        komentar: "Patok sungai sesuai kesepakatan adat.",
      },
    });

    const res = await GET_ULASAN(reqUlasan(id), ctx(id));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toHaveLength(1);
  });

  it("GET /ulasan 404 bila item induk tidak ditemukan", async () => {
    const res = await GET_ULASAN(reqUlasan("999999"), ctx("999999"));
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toContain(
      "application/problem+json",
    );
  });
});
