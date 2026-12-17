import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { ambilSesi } from "@/lib/dal";
import { buatItem, hapusItem } from "@/app/dasbor/actions";
import { prisma } from "@/lib/prisma";
import type { Pengguna } from "@/lib/otorisasi";
import { A, ADMIN, B, buatDataUji } from "../data-uji";

const sebagai = (p: Pengguna | null) =>
  vi.mocked(ambilSesi).mockResolvedValue(p);

let id = 0;

const kirimHapus = () => {
  const fd = new FormData();
  fd.set("id", String(id));
  return hapusItem({}, fd);
};

const sisa = () => prisma.item.count({ where: { id } });

beforeEach(async () => {
  id = (await buatDataUji()).id;
});

describe("Server Action hapusItem dipanggil langsung", () => {
  it.each<[string, Pengguna | null, string, number]>([
    ["tanpa sesi", null, "Silakan masuk terlebih dahulu.", 1],
    ["pengguna lain (IDOR)", B, "Item tidak ditemukan.", 1],
    ["pemilik", A, "Item dihapus.", 0],
    ["admin melewati kepemilikan", ADMIN, "Item dihapus.", 0],
  ])("%s", async (_nama, p, pesan, jumlahSisa) => {
    sebagai(p);
    expect((await kirimHapus()).pesan).toBe(pesan);
    expect(await sisa()).toBe(jumlahSisa);
  });
});

describe("Server Action buatItem dipanggil langsung", () => {
  it("tanpa sesi ditolak dan data tidak bertambah", async () => {
    sebagai(null);
    const fd = new FormData();
    fd.set("judul", "Ulayat Tanpa Sesi");
    fd.set("kategori", "ZonaSagu");
    fd.set("distrik", "Iwaka");
    fd.set("luasHektar", "15");
    fd.set("deskripsi", "Percobaan tanpa sesi.");

    const hasil = await buatItem({}, fd);
    expect(hasil.pesan).toBe("Silakan masuk terlebih dahulu.");
    expect(await prisma.item.count()).toBe(1);
  });

  it("mengikat pemilikId dari sesi server dan mengabaikan injeksi pemilikId dari formulir", async () => {
    sebagai(B);
    const fd = new FormData();
    fd.set("judul", "Zona Sagu Sah Milik B");
    fd.set("kategori", "ZonaSagu");
    fd.set("distrik", "Mimika Baru");
    fd.set("luasHektar", "21");
    fd.set("deskripsi", "Patok batas alam sungai sagu.");
    fd.set("pemilikId", A.id); // percobaan memalsukan pemilikId orang lain

    const hasil = await buatItem({}, fd);
    expect(hasil.pesan).toBe("Item tersimpan.");

    const tersimpan = await prisma.item.findUnique({
      where: { judul: "Zona Sagu Sah Milik B" },
    });
    expect(tersimpan?.pemilikId).toBe(B.id);
  });
});
