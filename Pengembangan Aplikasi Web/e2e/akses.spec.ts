import { test, expect } from "@playwright/test";

test.describe("tanpa login", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("halaman dasbor dialihkan ke /masuk", async ({ page }) => {
    await page.goto("/dasbor");
    await expect(page).toHaveURL(/\/masuk/);
  });

  test("POST /api/v1/item ditolak 401 tanpa menulis data", async ({ page }) => {
    const res = await page.request.post("/api/v1/item", {
      data: {
        judul: "Tanpa Sesi Ulayat",
        kategori: "HutanAdat",
        distrik: "Kuala Kencana",
        luasHektar: 10,
        deskripsi: "Percobaan tanpa autentikasi.",
      },
    });
    expect(res.status()).toBe(401);
    const cek = await page.request.get(
      "/api/v1/item?q=" + encodeURIComponent("Tanpa Sesi Ulayat"),
    );
    expect(cek.status()).toBe(200);
    const isi = (await cek.json()) as { data: unknown[] };
    expect(isi.data).toEqual([]);
  });
});

test.describe("sebagai pengguna1", () => {
  test.use({ storageState: "playwright/.auth/pengguna1.json" });

  test("peran salah: daftar pengguna ditolak 403 tanpa membocorkan email", async ({
    page,
  }) => {
    const res = await page.request.get("/api/v1/pengguna");
    expect(res.status()).toBe(403);
    expect(await res.text()).not.toContain("@uji.local");
  });

  test("IDOR PATCH /api/v1/item/9002 milik pengguna2 menghasilkan 404 tanpa bocor data", async ({
    page,
  }) => {
    const res = await page.request.patch("/api/v1/item/9002", {
      data: { judul: "Percobaan Ubah Pihak Lain" },
    });
    expect(res.status()).toBe(404);
    expect(await res.text()).not.toContain("Zona Sagu Uji Pemohon 2");
  });

  test("IDOR DELETE /api/v1/item/9002 milik pengguna2 menghasilkan 404", async ({
    page,
  }) => {
    const res = await page.request.delete("/api/v1/item/9002");
    expect(res.status()).toBe(404);
    expect(await res.text()).not.toContain("Zona Sagu Uji Pemohon 2");
  });
});

test.describe("sebagai admin (kontrol positif)", () => {
  test.use({ storageState: "playwright/.auth/admin.json" });

  test("daftar pengguna dapat dibaca dengan status 200", async ({ page }) => {
    const res = await page.request.get("/api/v1/pengguna");
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain("admin@uji.local");
  });
});

test.describe("header keamanan HTTP (Pengayaan Modul 11+12)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("GET / menyertakan CSP & nosniff serta menyembunyikan X-Powered-By", async ({
    page,
  }) => {
    const res = await page.request.get("/");
    expect(res.status()).toBe(200);
    const headers = res.headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-powered-by"]).toBeUndefined();
  });
});
