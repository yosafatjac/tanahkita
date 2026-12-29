import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  daftarItemMilik,
  ambilItemMilik,
  ubahItemMilik,
  hapusItemMilik,
} from "@/lib/layanan/item";
import type { Pengguna } from "@/lib/otorisasi";
import { bersihkanDb, buatAkunUji, buatItemUji } from "../fixture";

let a: Pengguna & { email: string; name: string };
let b: Pengguna & { email: string; name: string };
let admin: Pengguna & { email: string; name: string };
let itemAId: number;

beforeEach(async () => {
  await bersihkanDb();
  a = await buatAkunUji("pemilik-a");
  b = await buatAkunUji("pemilik-b");
  admin = await buatAkunUji("admin-dal", "ADMIN");
  const itemA = await buatItemUji(a.id, "Hutan Adat A", "HutanAdat");
  itemAId = itemA.id;
});

describe("DAL item dengan basis data uji", () => {
  it("daftarItemMilik hanya mengembalikan item milik pemanggil", async () => {
    await buatItemUji(b.id, "Zona Sagu B", "ZonaSagu");
    const hasil = await daftarItemMilik(a);
    expect(hasil.map((i) => i.judul)).toEqual(["Hutan Adat A"]);
  });

  it("ambilItemMilik pada item milik pengguna lain menghasilkan null (anti-IDOR)", async () => {
    const milikB = await buatItemUji(b.id, "Lembah Keramat Rahasia B", "LembahKeramat");
    expect(await ambilItemMilik(a, milikB.id)).toBeNull();
    expect((await ambilItemMilik(a, itemAId))?.judul).toBe("Hutan Adat A");
  });

  it("ubahItemMilik tidak mengubah item milik pengguna lain dan membalas null", async () => {
    const milikB = await buatItemUji(b.id, "Pesisir Ulayat Asli B", "PesisirUlayat");
    const hasil = await ubahItemMilik(a, milikB.id, { judul: "Dibajak Pemohon A" });
    expect(hasil).toBeNull();

    const diDb = await prisma.item.findUnique({ where: { id: milikB.id } });
    expect(diDb?.judul).toBe("Pesisir Ulayat Asli B");
  });

  it("hapusItemMilik terhadap item milik pengguna lain membalas false dan tidak menghapus baris", async () => {
    const milikB = await buatItemUji(b.id, "Jangan Dihapus B", "PerkebunanKomunal");
    const terhapus = await hapusItemMilik(a, milikB.id);
    expect(terhapus).toBe(false);
    expect(await prisma.item.count({ where: { id: milikB.id } })).toBe(1);
  });

  it("hapusItemMilik oleh pemilik sah membalas true dan menghapus baris di DB", async () => {
    const terhapus = await hapusItemMilik(a, itemAId);
    expect(terhapus).toBe(true);
    expect(await prisma.item.count({ where: { id: itemAId } })).toBe(0);
  });

  it("daftarItemMilik oleh ADMIN melihat seluruh item lintas pemilik", async () => {
    await buatItemUji(b.id, "Zona Sagu B", "ZonaSagu");
    const hasil = await daftarItemMilik(admin);
    expect(hasil.map((i) => i.judul).sort()).toEqual([
      "Hutan Adat A",
      "Zona Sagu B",
    ]);
  });
});
