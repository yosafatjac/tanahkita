import { describe, it, expect } from "vitest";
import { boleh, cakupanItem, type Izin, type Peran } from "./otorisasi";

describe("Matriks Akses RBAC (boleh)", () => {
  it.each<[Peran, Izin, boolean]>([
    ["PENGGUNA", "item:buat", true],
    ["PENGGUNA", "item:kelola-semua", false],
    ["PENGGUNA", "ulasan:buat", true],
    ["PENGGUNA", "ulasan:kelola-semua", false],
    ["PENGGUNA", "pengguna:lihat", true], // UJI CI MERAH SEMENTARA
    ["PENGGUNA", "pengguna:ubah-peran", false],
    ["VERIFIKATOR", "item:buat", true],
    ["VERIFIKATOR", "item:kelola-semua", false],
    ["VERIFIKATOR", "ulasan:kelola-semua", true],
    ["VERIFIKATOR", "pengguna:lihat", false],
    ["ADMIN", "item:buat", true],
    ["ADMIN", "item:kelola-semua", true],
    ["ADMIN", "ulasan:kelola-semua", true],
    ["ADMIN", "pengguna:lihat", true],
    ["ADMIN", "pengguna:ubah-peran", true],
  ])("%s, izin %s: %s", (peran, izin, hasil) => {
    expect(boleh({ id: "u-uji", peran }, izin)).toBe(hasil);
  });
});

describe("Cakupan Kepemilikan Data (cakupanItem)", () => {
  it("mengunci pemilikId untuk PENGGUNA dan VERIFIKATOR serta membuka seluruhnya untuk ADMIN", () => {
    expect(cakupanItem({ id: "u-1", peran: "PENGGUNA" })).toEqual({
      pemilikId: "u-1",
    });
    expect(cakupanItem({ id: "u-2", peran: "VERIFIKATOR" })).toEqual({
      pemilikId: "u-2",
    });
    expect(cakupanItem({ id: "u-adm", peran: "ADMIN" })).toEqual({});
  });
});
