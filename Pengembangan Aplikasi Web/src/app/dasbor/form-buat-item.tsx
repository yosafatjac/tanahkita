"use client";

import React, { useActionState } from "react";
import { buatItem } from "./actions";

export function FormBuatItem() {
  const [status, aksi, pending] = useActionState(buatItem, {});

  return (
    <form
      action={aksi}
      className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm space-y-4"
    >
      <div>
        <h2 className="text-lg font-bold text-stone-900">
          Daftarkan Wilayah Ulayat Milik Anda
        </h2>
        <p className="text-xs text-stone-500">
          Kepemilikan otomatis diikat ke ID sesi Anda di server (tanpa input pemilikId).
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="judul"
            className="block text-xs font-semibold text-stone-700 mb-1"
          >
            Judul Wilayah Ulayat
          </label>
          <input
            id="judul"
            name="judul"
            required
            minLength={3}
            maxLength={80}
            placeholder="Contoh: Hutan Sagu Marga Iwaka"
            className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="kategori"
            className="block text-xs font-semibold text-stone-700 mb-1"
          >
            Kategori
          </label>
          <select
            id="kategori"
            name="kategori"
            defaultValue="HutanAdat"
            className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
          >
            <option value="HutanAdat">Hutan Adat</option>
            <option value="ZonaSagu">Zona Sagu</option>
            <option value="PesisirUlayat">Pesisir Ulayat</option>
            <option value="LembahKeramat">Lembah Keramat</option>
            <option value="PerkebunanKomunal">Perkebunan Komunal</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="distrik"
            className="block text-xs font-semibold text-stone-700 mb-1"
          >
            Distrik
          </label>
          <input
            id="distrik"
            name="distrik"
            required
            defaultValue="Kuala Kencana"
            className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="luasHektar"
            className="block text-xs font-semibold text-stone-700 mb-1"
          >
            Luas (Hektar)
          </label>
          <input
            id="luasHektar"
            name="luasHektar"
            type="number"
            step="0.1"
            min="0.1"
            required
            defaultValue="12.5"
            className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="deskripsi"
          className="block text-xs font-semibold text-stone-700 mb-1"
        >
          Deskripsi Patok Batas Alam
        </label>
        <textarea
          id="deskripsi"
          name="deskripsi"
          rows={2}
          required
          minLength={3}
          maxLength={500}
          placeholder="Batas utara kali jernih, batas selatan rumpun sagu tua..."
          className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
        />
      </div>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-amber-800 px-4 py-2 text-xs font-bold text-white hover:bg-amber-900 disabled:opacity-60 transition-colors"
        >
          {pending ? "Menyimpan..." : "+ Simpan Wilayah Ulayat"}
        </button>
        {status.pesan && (
          <span
            aria-live="polite"
            className={`text-xs font-semibold ${status.sukses ? "text-emerald-700" : "text-red-700"}`}
          >
            {status.pesan}
          </span>
        )}
      </div>
    </form>
  );
}
