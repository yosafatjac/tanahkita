import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn().mockResolvedValue({ id: "uji-keamanan", peran: "PENGGUNA" }),
}));

import nextConfig from "../../next.config";
import { GET, POST } from "@/app/api/v1/item/route";
import { catatKejadian } from "@/lib/log-keamanan";
import { prisma } from "@/lib/prisma";

const URL_ITEM = "http://localhost/api/v1/item";

function kumpulBerkasSrc(dir: string): string[] {
  const hasil: string[] = [];
  for (const entri of readdirSync(dir)) {
    const jalur = join(dir, entri);
    const info = statSync(jalur);
    if (info.isDirectory()) {
      if (entri === "generated") continue;
      hasil.push(...kumpulBerkasSrc(jalur));
    } else if (/\.(ts|tsx)$/.test(entri)) {
      hasil.push(jalur);
    }
  }
  return hasil;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await prisma.ulasan.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.upsert({
    where: { id: "uji-keamanan" },
    update: {},
    create: {
      id: "uji-keamanan",
      name: "Penguji Keamanan",
      email: "uji-keamanan@contoh.test",
      emailVerified: false,
      role: "PENGGUNA",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });
  await prisma.item.create({
    data: {
      judul: "Hutan Adat Mimika Timur",
      kategori: "HutanAdat",
      distrik: "Mimika Timur",
      luasHektar: 35.0,
      deskripsi: "Wilayah hutan adat sintetis untuk pengujian keamanan.",
      tersedia: true,
      pemilikId: "uji-keamanan",
    },
  });
});

describe("A05: Pencarian aman ?q= dan pencegahan SQL Injection", () => {
  it("menolak payload SQLi (%' OR 1=1-- ) tanpa membocorkan data & mencatat log A09", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const q = encodeURIComponent("%' OR 1=1-- ");
    const res = await GET(new Request(`${URL_ITEM}?q=${q}`));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toEqual([]);
    expect(body.meta.total).toBe(0);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const logObj = JSON.parse(String(warnSpy.mock.calls[0]?.[0])) as {
      event: string;
      rute: string;
    };
    expect(logObj.event).toBe("pencarian_mencurigakan");
    expect(logObj.rute).toBe("GET /api/v1/item");
  });

  it("menolak parameter q melebihi 50 karakter dengan 400 Problem Details", async () => {
    const panjang = "a".repeat(51);
    const res = await GET(new Request(`${URL_ITEM}?q=${panjang}`));

    expect(res.status).toBe(400);
    expect(res.headers.get("Content-Type")).toContain(
      "application/problem+json",
    );
  });

  it("pencarian normal q=Hutan mengembalikan item yang cocok", async () => {
    const res = await GET(new Request(`${URL_ITEM}?q=Hutan`));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].judul).toBe("Hutan Adat Mimika Timur");
  });
});

describe("A05 & A01: Stored XSS, kebersihan sink berbahaya, & strict body", () => {
  it("menyimpan payload XSS sebagai teks literal tanpa sink dangerouslySetInnerHTML", async () => {
    const payloadXss = "<img src=x onerror=alert(1)>";
    const resPost = await POST(
      new Request(URL_ITEM, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          judul: "Lembah Uji XSS",
          kategori: "LembahKeramat",
          distrik: "Kwamki Narama",
          luasHektar: 12,
          deskripsi: payloadXss,
        }),
      }),
    );

    expect(resPost.status).toBe(201);
    const dibuat = await resPost.json();
    expect(dibuat.deskripsi).toBe(payloadXss);

    const berkasSrc = kumpulBerkasSrc(join(process.cwd(), "src"));
    const temuanSink = berkasSrc.filter((jalur) => {
      const isi = readFileSync(jalur, "utf8");
      return (
        isi.includes("dangerouslySetInnerHTML") ||
        isi.includes("$queryRawUnsafe")
      );
    });
    expect(temuanSink).toEqual([]);
  });

  it("menolak properti asing (mass assignment) dengan 422 Problem Details", async () => {
    const res = await POST(
      new Request(URL_ITEM, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          judul: "Klaim Injeksi Properti",
          kategori: "ZonaSagu",
          distrik: "Iwaka",
          luasHektar: 15,
          deskripsi: "Pengujian strict object menolak pemilikId.",
          pemilikId: "admin-palsu",
        }),
      }),
    );

    expect(res.status).toBe(422);
    expect(res.headers.get("Content-Type")).toContain(
      "application/problem+json",
    );
  });
});

describe("A02: Header keamanan HTTP di next.config.ts", () => {
  it("menonaktifkan X-Powered-By dan menyertakan header keamanan wajib", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);

    const daftar = await nextConfig.headers?.();
    expect(daftar).toBeDefined();
    expect(daftar?.length).toBeGreaterThanOrEqual(1);

    const aturan = daftar?.[0];
    expect(aturan?.source).toBe("/(.*)");
    const peta = new Map(aturan?.headers.map((h) => [h.key, h.value]));

    expect(peta.get("Content-Security-Policy")).toContain("default-src 'self'");
    expect(peta.get("Content-Security-Policy")).toContain(
      "frame-ancestors 'none'",
    );
    expect(peta.get("X-Content-Type-Options")).toBe("nosniff");
    expect(peta.get("X-Frame-Options")).toBe("DENY");
    expect(peta.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(peta.get("Permissions-Policy")).toContain("geolocation=()");
  });
});

describe("A09: Logging keamanan terstruktur JSON & redaksi rahasia", () => {
  it("mencatat JSON satu baris dan menyensor password/token menjadi [REDACTED]", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    catatKejadian("akses_ditolak", {
      userId: "u-uji",
      rute: "PATCH /api/v1/item/1",
      password: "RahasiaJanganBocorkan",
      token: "tok-rahasia",
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const baris = String(warnSpy.mock.calls[0]?.[0]);
    expect(baris).not.toContain("RahasiaJanganBocorkan");
    expect(baris).not.toContain("tok-rahasia");

    const parsed = JSON.parse(baris) as Record<string, unknown>;
    expect(parsed.layanan).toBe("tanahkita-web");
    expect(parsed.event).toBe("akses_ditolak");
    expect(Number.isNaN(Date.parse(String(parsed.waktu)))).toBe(false);
    expect(parsed.password).toBe("[REDACTED]");
    expect(parsed.token).toBe("[REDACTED]");
  });
});
