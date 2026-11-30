import { connection } from "next/server";
import { ambilCuaca } from "@/lib/eksternal/cuaca";

// Server Component: berjalan saat permintaan di dalam Suspense, tidak di-cache
export default async function KartuCuaca() {
  await connection();
  const cuaca = await ambilCuaca();

  if (!cuaca) {
    return (
      <p
        role="status"
        className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950"
      >
        Data suhu wilayah Mimika belum tersedia. Katalog tetap dapat digunakan.
      </p>
    );
  }

  return (
    <p className="rounded-xl border border-stone-200 bg-white p-3.5 text-sm text-stone-800 shadow-xs">
      Suhu terkini di sekitar Kabupaten Mimika:{" "}
      <strong className="text-amber-900">{cuaca.suhuC} °C</strong> (data pukul{" "}
      {cuaca.waktu.slice(11)} WIT, sumber Open-Meteo)
    </p>
  );
}
