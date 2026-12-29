import { test, expect } from "@playwright/test";

test.use({ storageState: "playwright/.auth/pengguna1.json" });

test("pengguna menambah wilayah ulayat di dasbor dan melihatnya di katalog", async ({
  page,
}) => {
  await page.goto("/dasbor");
  await page.getByLabel("Judul Wilayah Ulayat").fill("Hutan Sagu Uji E2E Mimika");
  await page.getByLabel("Kategori").selectOption("ZonaSagu");
  await page.getByLabel("Distrik").fill("Mimika Baru");
  await page.getByLabel("Luas (Hektar)").fill("18.5");
  await page
    .getByLabel("Deskripsi Patok Batas Alam")
    .fill("Data sintetis dari pengujian end-to-end Playwright.");
  await page.getByRole("button", { name: "+ Simpan Wilayah Ulayat" }).click();

  await expect(page.getByText("Item tersimpan.")).toBeVisible();

  await page.goto("/katalog");
  await expect(
    page.getByRole("heading", { name: "Hutan Sagu Uji E2E Mimika" }),
  ).toBeVisible();
});
