import { vi, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";

vi.mock("server-only", () => ({}));

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("_uji")) {
  throw new Error("DATABASE_URL bukan basis data uji. Periksa .env.test.");
}

afterAll(async () => {
  await prisma.$disconnect();
});
