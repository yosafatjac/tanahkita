import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

// Teruskan variabel .env.test ke webServer (next build & next start), menimpa .env lokal agar memakai produk_uji.
// Di CI, gunakan env tingkat job dari .github/workflows/ci.yml agar tidak tertimpa.
config({ path: ".env.test", override: !process.env.CI });
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1, // satu basis data uji bersama
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [
    { name: "setup", testMatch: /.*\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: process.env.CI
      ? `npx next start -p ${PORT}`
      : `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
