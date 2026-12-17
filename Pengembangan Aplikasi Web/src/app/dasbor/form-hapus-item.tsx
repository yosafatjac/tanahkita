"use client";

import React, { useActionState } from "react";
import { hapusItem } from "./actions";

export function FormHapusItem({ id }: { id: number }) {
  const [status, aksi, pending] = useActionState(hapusItem, {});

  return (
    <form action={aksi} className="flex items-center gap-2">
      {/* Nilai id di DOM dapat diubah pengguna lewat DevTools; server tetap memeriksa pemilikId */}
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60 transition-colors"
      >
        {pending ? "Menghapus..." : "Hapus"}
      </button>
      {status.pesan && (
        <span aria-live="polite" className="text-xs font-medium text-stone-700">
          {status.pesan}
        </span>
      )}
    </form>
  );
}
