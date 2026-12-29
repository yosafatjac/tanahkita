import { test as setup, expect } from "@playwright/test";

const AKUN = ["pengguna1", "pengguna2", "admin"];

for (const akun of AKUN) {
  setup(`masuk sebagai ${akun}`, async ({ page }) => {
    await page.goto("/masuk");
    await page.getByLabel("Email").fill(`${akun}@uji.local`);
    await page.getByLabel("Kata sandi").fill(process.env.SANDI_UJI!);
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page).toHaveURL(/\/dasbor/);
    await page.context().storageState({
      path: `playwright/.auth/${akun}.json`,
    });
  });
}
