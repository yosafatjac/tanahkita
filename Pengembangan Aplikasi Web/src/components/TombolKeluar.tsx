import React from "react";
import { keluar } from "@/app/(auth)/actions";

export function TombolKeluar() {
  return (
    <form action={keluar}>
      <button
        type="submit"
        className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-amber-200 hover:text-white hover:bg-amber-900 underline underline-offset-2 transition-colors"
      >
        Keluar
      </button>
    </form>
  );
}
