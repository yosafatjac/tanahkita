import React, { Suspense } from "react";
import Link from "next/link";
import { ambilSesi } from "@/lib/dal";
import { keluar } from "@/app/(auth)/actions";
import { FormTambahUlayat } from "@/components/FormTambahUlayat";

export const metadata = {
  title: "Tambah Wilayah Ulayat — TanahKita Mimika",
  description:
    "Formulir pendaftaran dan pembuktian wilayah tanah ulayat adat Kabupaten Mimika.",
};

async function BannerSesiTambah() {
  const sesi = await ambilSesi();

  return (
    <div className="p-4 rounded-xl border bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span
            className={`w-3 h-3 rounded-full ${sesi ? "bg-emerald-500 animate-pulse" : "bg-amber-400"}`}
          />
          <div>
            <p className="text-xs font-bold text-stone-800">
              {sesi ? (
                <>
                  Sesi Aktif:{" "}
                  <span className="text-emerald-700">
                    {sesi.nama ?? sesi.email ?? sesi.id}
                  </span>{" "}
                  ({sesi.peran})
                </>
              ) : (
                <>
                  Status Sesi:{" "}
                  <span className="text-amber-800">Tamu (Belum Masuk)</span>
                </>
              )}
            </p>
            <p className="text-[11px] text-stone-500">
              {sesi
                ? "Sesi Better Auth terverifikasi di PostgreSQL (HttpOnly). Berwenang menambah arsip ulayat baru."
                : "Silakan masuk terlebih dahulu agar kepemilikan arsip tercatat atas akun Anda."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {sesi ? (
            <form action={keluar}>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-stone-100 text-stone-700 hover:bg-stone-200 border border-stone-300 transition-colors"
              >
                Keluar Sesi
              </button>
            </form>
          ) : (
            <Link
              href="/masuk"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-700 text-white hover:bg-amber-800 transition-colors"
            >
              Masuk Akun
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default function HalamanTambahUlayat() {
  return (
    <div className="space-y-6">
      <Suspense
        fallback={
          <div className="p-4 rounded-xl border bg-white text-xs text-stone-500">
            Memeriksa status sesi pengguna...
          </div>
        }
      >
        <BannerSesiTambah />
      </Suspense>
      <FormTambahUlayat />
    </div>
  );
}
