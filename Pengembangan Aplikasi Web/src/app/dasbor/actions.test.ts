import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));
vi.mock("@/lib/layanan/item", () => ({
  buatItemMilik: vi.fn(),
  hapusItemMilik: vi.fn(),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

import { revalidatePath, revalidateTag } from "next/cache";
import { ambilSesi } from "@/lib/dal";
import { buatItemMilik, hapusItemMilik } from "@/lib/layanan/item";
import { buatItem, hapusItem } from "./actions";

function form(isi: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(isi)) fd.set(k, v);
  return fd;
}

const sah = {
  judul: "Hutan Adat Iwaka",
  kategori: "HutanAdat",
  distrik: "Kuala Kencana",
  luasHektar: "42.5",
  deskripsi: "Patok batas alami sungai jernih dan rumpun sagu tua.",
};

describe("buatItem (unit mock)", () => {
  it("tanpa sesi: ditolak dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);
    const hasil = await buatItem({}, form(sah));
    expect(hasil.pesan).toBe("Silakan masuk terlebih dahulu.");
    expect(hasil.sukses).toBeUndefined();
    expect(buatItemMilik).not.toHaveBeenCalled();
  });

  it("isian tidak valid: ditolak di validasi sebelum DAL", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    const hasil = await buatItem({}, form({ ...sah, judul: "Ab" }));
    expect(hasil.pesan).toBe("Periksa kembali isian formulir.");
    expect(buatItemMilik).not.toHaveBeenCalled();
  });

  it("pemilik diambil dari sesi server, mengabaikan injeksi pemilikId dari formulir", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    const hasil = await buatItem({}, form({ ...sah, pemilikId: "u-2" }));
    expect(hasil).toEqual({ pesan: "Item tersimpan.", sukses: true });
    expect(buatItemMilik).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u-1", peran: "PENGGUNA" }),
      expect.objectContaining({ judul: sah.judul, tersedia: true }),
    );
    expect(revalidateTag).toHaveBeenCalledWith("item", "max");
    expect(revalidatePath).toHaveBeenCalledWith("/dasbor");
  });
});

describe("hapusItem (unit mock)", () => {
  it("tanpa sesi: ditolak dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);
    const hasil = await hapusItem({}, form({ id: "1" }));
    expect(hasil.pesan).toBe("Silakan masuk terlebih dahulu.");
    expect(hapusItemMilik).not.toHaveBeenCalled();
  });

  it("id tidak valid: ditolak sebelum memanggil DAL", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    const hasil = await hapusItem({}, form({ id: "bukan-angka" }));
    expect(hasil.pesan).toBe("ID item tidak valid.");
    expect(hapusItemMilik).not.toHaveBeenCalled();
  });

  it("bukan pemilik (DAL mengembalikan false): membalas Item tidak ditemukan", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    vi.mocked(hapusItemMilik).mockResolvedValue(false);
    const hasil = await hapusItem({}, form({ id: "9002" }));
    expect(hasil.pesan).toBe("Item tidak ditemukan.");
    expect(hapusItemMilik).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u-1" }),
      9002,
    );
  });

  it("pemilik sah (DAL mengembalikan true): sukses menghapus dan merevalidasi cache", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    vi.mocked(hapusItemMilik).mockResolvedValue(true);
    const hasil = await hapusItem({}, form({ id: "9001" }));
    expect(hasil).toEqual({ pesan: "Item dihapus.", sukses: true });
    expect(revalidateTag).toHaveBeenCalledWith("item", "max");
    expect(revalidatePath).toHaveBeenCalledWith("/katalog");
  });
});
