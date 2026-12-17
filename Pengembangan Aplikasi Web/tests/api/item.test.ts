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
import { GET, POST } from "@/app/api/v1/item/route";
import { prisma } from "@/lib/prisma";

const URL_ITEM = "http://localhost/api/v1/item";

const kirim = (body: string) =>
  POST(
    new Request(URL_ITEM, {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json" },
    }),
  );

const baru = {
  judul: "Zona Sagu Komunal Iwaka",
  kategori: "ZonaSagu",
  distrik: "Iwaka",
  luasHektar: 18.5,
  deskripsi: "Hamparan sagu komunal marga untuk uji otomatis Vitest.",
  tersedia: true,
};

beforeEach(async () => {
  await prisma.ulasan.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.upsert({
    where: { id: "uji-modul9" },
    update: {},
    create: {
      id: "uji-modul9",
      name: "Penguji Modul 9",
      email: "uji-modul9@contoh.test",
      emailVerified: false,
      role: "ADMIN",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });
  await prisma.item.create({
    data: {
      judul: "Hutan Adat Uji Sintetis",
      kategori: "HutanAdat",
      distrik: "Kuala Kencana",
      luasHektar: 42.0,
      deskripsi: "Data uji sintetis wilayah ulayat.",
      tersedia: true,
    },
  });
});

describe("GET dan POST /api/v1/item", () => {
  it("GET 200 berisi satu item beserta metadata paginasi", async () => {
    const res = await GET(new Request(`${URL_ITEM}?halaman=1&batas=10`));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.meta).toEqual({ halaman: 1, batas: 10, total: 1 });
  });

  it("GET 400 Problem Details bila parameter batas melebihi 50", async () => {
    const res = await GET(new Request(`${URL_ITEM}?batas=500`));
    expect(res.status).toBe(400);
    expect(res.headers.get("Content-Type")).toContain(
      "application/problem+json",
    );
  });

  it("POST 201, header Location, dan cache ditandai basi", async () => {
    const res = await kirim(JSON.stringify(baru));
    expect(res.status).toBe(201);
    expect(res.headers.get("Location")).toMatch(/^\/api\/v1\/item\/\d+$/);
    expect(revalidateTag).toHaveBeenCalledWith("item", "max");
  });
});

describe("POST /api/v1/item menolak masukan salah", () => {
  it.each([
    ["JSON rusak", "{rusak", 400],
    ["judul kosong", JSON.stringify({ ...baru, judul: "" }), 422],
    [
      "kategori di luar pilihan",
      JSON.stringify({ ...baru, kategori: "transportasi" }),
      422,
    ],
    [
      "judul duplikat",
      JSON.stringify({ ...baru, judul: "Hutan Adat Uji Sintetis" }),
      409,
    ],
  ])("%s", async (_nama, body, status) => {
    const res = await kirim(body);
    expect(res.status).toBe(status);
    expect(res.headers.get("Content-Type")).toContain(
      "application/problem+json",
    );
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
