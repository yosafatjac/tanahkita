import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { catatKejadian } from "@/lib/log-keamanan";
import { problem } from "@/lib/api/problem";
import { prisma } from "@/lib/prisma";

// GET /api/v1/pengguna — Khusus peran ADMIN (menunjukkan perbedaan 401 vs 403 vs 200)
export async function GET() {
  const p = await ambilSesi();
  if (!p) {
    catatKejadian("akses_ditolak", {
      rute: "GET /api/v1/pengguna",
      alasan: "tanpa_sesi",
    });
    return problem(401, "Unauthorized", {
      detail: "Silakan masuk terlebih dahulu.",
    });
  }
  if (!boleh(p, "pengguna:lihat")) {
    catatKejadian("akses_ditolak", {
      rute: "GET /api/v1/pengguna",
      userId: p.id,
      peran: p.peran,
      alasan: "izin_ditolak",
    });
    return problem(403, "Forbidden", {
      detail: "Peran Anda tidak memiliki izin ini.",
    });
  }

  const data = await prisma.user.findMany({
    select: { id: true, name: true, email: true, role: true }, // DTO minimal tanpa password/token
    orderBy: { createdAt: "asc" },
  });
  return Response.json({ data });
}
