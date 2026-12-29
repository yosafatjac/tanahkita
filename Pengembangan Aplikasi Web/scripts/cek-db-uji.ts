import { existsSync } from "node:fs";
import { resolve } from "node:path";

const berkasEnv = resolve(process.cwd(), ".env.test");
if (!process.env.CI && !existsSync(berkasEnv)) {
  console.error("Galat: berkas .env.test tidak ditemukan.");
  process.exit(1);
}

const url = process.env.DATABASE_URL ?? "";
let namaDb = "";
try {
  namaDb = new URL(url).pathname.replace(/^\//, "");
} catch {
  console.error("Galat: format DATABASE_URL tidak valid.");
  process.exit(1);
}

if (!namaDb.includes("_uji")) {
  console.error("Galat: nama basis data pada DATABASE_URL wajib memuat '_uji'.");
  process.exit(1);
}
