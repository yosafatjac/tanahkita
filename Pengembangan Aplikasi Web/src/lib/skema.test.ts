import { describe, it, expect } from "vitest";
import { skemaItemBaru, skemaItemUbah } from "./skema";

const sah = {
  judul: "Hutan Adat Marga Iwaka",
  kategori: "HutanAdat" as const,
  distrik: "Kuala Kencana",
  luasHektar: 42.5,
  deskripsi: "Batas utara sungai jernih dan patok kayu besi adat.",
};

describe("skemaItemBaru", () => {
  it.each([
    ["data lengkap", sah],
    ["judul tepat 3 karakter (batas bawah)", { ...sah, judul: "Abc" }],
    ["judul tepat 80 karakter (batas atas)", { ...sah, judul: "A".repeat(80) }],
    ["luasHektar batas positif 0.1", { ...sah, luasHektar: 0.1 }],
  ])("menerima %s", (_kasus, data) => {
    expect(skemaItemBaru.safeParse(data).success).toBe(true);
  });

  it.each([
    ["judul 2 karakter", { ...sah, judul: "Ab" }, "judul"],
    ["judul hanya spasi", { ...sah, judul: "   " }, "judul"],
    ["judul 81 karakter", { ...sah, judul: "A".repeat(81) }, "judul"],
    ["kategori di luar pilihan", { ...sah, kategori: "transportasi" }, "kategori"],
    ["luasHektar nol", { ...sah, luasHektar: 0 }, "luasHektar"],
    ["deskripsi 2 karakter", { ...sah, deskripsi: "Ab" }, "deskripsi"],
  ])("menolak %s pada field %s", (_kasus, data, field) => {
    const hasil = skemaItemBaru.safeParse(data);
    expect(hasil.success).toBe(false);
    expect(hasil.error?.issues[0].path).toEqual([field]);
  });

  it("menolak field tambahan pemilikId (anti-mass-assignment)", () => {
    const hasil = skemaItemBaru.safeParse({ ...sah, pemilikId: "u-lain" });
    expect(hasil.success).toBe(false);
  });
});

describe("skemaItemUbah", () => {
  it("menerima pembaruan sebagian dengan 1 field sah", () => {
    expect(skemaItemUbah.safeParse({ judul: "Hutan Baru" }).success).toBe(true);
  });

  it("menolak objek kosong dan properti asing pemilikId", () => {
    expect(skemaItemUbah.safeParse({}).success).toBe(false);
    expect(
      skemaItemUbah.safeParse({ judul: "Sah", pemilikId: "admin-palsu" }).success,
    ).toBe(false);
  });
});
