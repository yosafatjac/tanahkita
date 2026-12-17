import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { ambilSesi } from "@/lib/dal";
import { POST as buatItemApi } from "@/app/api/v1/item/route";
import { DELETE, PATCH } from "@/app/api/v1/item/[id]/route";
import { GET as daftarPengguna } from "@/app/api/v1/pengguna/route";
import type { Pengguna } from "@/lib/otorisasi";
import { A, ADMIN, B, VERIFIKATOR, buatDataUji } from "../data-uji";

const sebagai = (p: Pengguna | null) =>
  vi.mocked(ambilSesi).mockResolvedValue(p);

let id = "";

const hapus = () =>
  DELETE(
    new Request(`http://localhost/api/v1/item/${id}`, { method: "DELETE" }),
    { params: Promise.resolve({ id }) },
  );

const ubah = () =>
  PATCH(
    new Request(`http://localhost/api/v1/item/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deskripsi: "Deskripsi diperbarui penguji." }),
    }),
    { params: Promise.resolve({ id }) },
  );

beforeEach(async () => {
  id = String((await buatDataUji()).id);
});

describe("DELETE /api/v1/item/{id} — matriks akses & anti-IDOR", () => {
  it.each<[string, Pengguna | null, number]>([
    ["tanpa sesi (401)", null, 401],
    ["pengguna lain — IDOR (404)", B, 404],
    ["verifikator bukan pemilik — IDOR (404)", VERIFIKATOR, 404],
    ["pemilik sah (204)", A, 204],
    ["admin melewati kepemilikan (204)", ADMIN, 204],
  ])("%s", async (_nama, p, status) => {
    sebagai(p);
    expect((await hapus()).status).toBe(status);
  });
});

describe("PATCH /api/v1/item/{id} — matriks akses & anti-IDOR", () => {
  it.each<[string, Pengguna | null, number]>([
    ["tanpa sesi (401)", null, 401],
    ["pengguna lain — IDOR (404)", B, 404],
    ["pemilik sah (200)", A, 200],
    ["admin melewati kepemilikan (200)", ADMIN, 200],
  ])("%s", async (_nama, p, status) => {
    sebagai(p);
    expect((await ubah()).status).toBe(status);
  });
});

describe("POST /api/v1/item — wajib sesi", () => {
  it("tanpa sesi menghasilkan 401 Problem Details", async () => {
    sebagai(null);
    const res = await buatItemApi(
      new Request("http://localhost/api/v1/item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          judul: "Klaim Tanpa Sesi",
          kategori: "ZonaSagu",
          deskripsi: "Harus ditolak 401.",
        }),
      }),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("Content-Type")).toContain(
      "application/problem+json",
    );
  });
});

describe("GET /api/v1/pengguna — pembedaan 401, 403, dan 200 DTO minimal", () => {
  it.each<[string, Pengguna | null, number]>([
    ["tanpa sesi (401)", null, 401],
    ["pengguna biasa (403)", A, 403],
    ["verifikator (403)", VERIFIKATOR, 403],
    ["admin (200)", ADMIN, 200],
  ])("%s", async (_nama, p, status) => {
    sebagai(p);
    const res = await daftarPengguna();
    expect(res.status).toBe(status);
    if (status === 200) {
      const body = await res.json();
      expect(body.data.length).toBeGreaterThanOrEqual(4);
      expect(body.data[0]).not.toHaveProperty("password");
    }
  });
});
