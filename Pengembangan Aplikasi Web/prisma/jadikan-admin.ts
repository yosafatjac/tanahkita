import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const email = process.argv[2];
const peranBaru = process.argv[3] ?? "ADMIN";

async function main() {
  if (!email) {
    throw new Error(
      "Pakai: npx tsx prisma/jadikan-admin.ts <email> [ADMIN|VERIFIKATOR|PENGGUNA]",
    );
  }
  const u = await prisma.user.update({
    where: { email },
    data: { role: peranBaru },
    select: { email: true, role: true },
  });
  console.log("Peran diperbarui:", u);
}

main().finally(() => prisma.$disconnect());
