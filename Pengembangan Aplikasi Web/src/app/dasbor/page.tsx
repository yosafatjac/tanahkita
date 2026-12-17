import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { sesiWajib } from "@/lib/dal";
import { daftarItemMilik } from "@/lib/layanan/item";
import { FormHapusItem } from "./form-hapus-item";
import { FormBuatItem } from "./form-buat-item";

export const metadata: Metadata = {
  title: "Dasbor Wilayah Ulayat Saya — TanahKita",
};

async function DaftarMilik() {
  const p = await sesiWajib(); // tanpa sesi sah di DB: langsung dialihkan ke /masuk
  const items = await daftarItemMilik(p); // ADMIN melihat semua; peran lain hanya pemilikId = p.id

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-stone-800">
          Masuk sebagai{" "}
          <strong className="font-bold text-amber-950">
            {p.nama ?? p.email ?? p.id}
          </strong>{" "}
          • Peran:{" "}
          <span className="inline-block rounded-md bg-amber-800 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
            {p.peran}
          </span>
        </div>
        <span className="text-[11px] text-stone-600">
          {p.peran === "ADMIN"
            ? "Cakupan ADMIN: menampilkan seluruh wilayah ulayat terdaftar"
            : `Cakupan Kepemilikan: hanya menampilkan item dengan pemilikId = ${p.id}`}
        </span>
      </div>

      <FormBuatItem />

      <div>
        <h2 className="text-lg font-bold text-stone-900 mb-3">
          Daftar Wilayah Ulayat dalam Cakupan Anda ({items.length})
        </h2>
        {items.length === 0 ? (
          <p className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
            Belum ada wilayah ulayat yang tercatat atas akun Anda.
          </p>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-stone-500">
                      #{item.id}
                    </span>
                    <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                      {item.kategori}
                    </span>
                    <Link
                      href={`/katalog/${item.id}`}
                      className="text-sm font-bold text-stone-900 hover:text-amber-800 underline-offset-2 hover:underline"
                    >
                      {item.judul}
                    </Link>
                  </div>
                  <p className="mt-1 text-xs text-stone-500">
                    Distrik {item.distrik} • {item.luasHektar} Ha •{" "}
                    {item.tersedia ? "Tersedia" : "Arsip Terbatas"}
                  </p>
                </div>

                <FormHapusItem id={item.id} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function HalamanDasbor() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900">
          Wilayah Ulayat Saya
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Pengelolaan arsip tanah ulayat berbasis sesi Data Access Layer (DAL) dan kepemilikan objek.
        </p>
      </div>

      <Suspense
        fallback={
          <p role="status" className="mt-4 text-sm text-stone-600">
            Memuat wilayah ulayat Anda...
          </p>
        }
      >
        <DaftarMilik />
      </Suspense>
    </div>
  );
}
