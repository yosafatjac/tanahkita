import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

const tanpaCache = { "Cache-Control": "no-store" };

export async function GET() {
  await connection(); // selalu dijalankan per permintaan
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json(
      { status: "ok", waktu: new Date().toISOString() },
      { headers: tanpaCache },
    );
  } catch {
    // detail galat cukup di log server, bukan di respons klien
    console.error("health check: basis data tidak dapat dihubungi");
    return Response.json(
      { status: "gagal", komponen: "database" },
      { status: 503, headers: tanpaCache },
    );
  }
}
