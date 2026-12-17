"use client";

import React, { useActionState } from "react";
import Link from "next/link";
import { masuk } from "../actions";

export function FormMasuk() {
  const [status, aksi, pending] = useActionState(masuk, {});

  return (
    <form
      action={aksi}
      className="mx-auto max-w-md space-y-4 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 shadow-sm"
    >
      <div>
        <h1 className="text-2xl font-bold text-stone-900">
          Masuk ke TanahKita
        </h1>
        <p className="mt-1 text-xs text-stone-600">
          Autentikasi sesi terkelola Better Auth (PostgreSQL 18 • HttpOnly Cookie).
        </p>
      </div>

      <div>
        <label
          htmlFor="email"
          className="block text-sm font-semibold text-stone-800 mb-1"
        >
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="pemohon@contoh.test"
          className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/20"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="block text-sm font-semibold text-stone-800 mb-1"
        >
          Kata sandi
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          placeholder="Minimal 8 karakter"
          className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/20"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-amber-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-900 disabled:opacity-60 transition-colors"
      >
        {pending ? "Memproses..." : "Masuk"}
      </button>

      {status.pesan && (
        <p
          aria-live="polite"
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {status.pesan}
        </p>
      )}

      <p className="pt-2 text-center text-xs text-stone-600">
        Belum memiliki akun?{" "}
        <Link
          href="/daftar"
          className="font-semibold text-amber-900 underline hover:text-amber-700"
        >
          Daftar akun baru
        </Link>
      </p>
    </form>
  );
}
