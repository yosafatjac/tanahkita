import React from "react";
import type { Metadata } from "next";
import { FormDaftar } from "./form-daftar";

export const metadata: Metadata = {
  title: "Daftar Akun — TanahKita Mimika",
};

export default function HalamanDaftar() {
  return (
    <div className="py-12 px-4 sm:px-6 lg:px-8">
      <FormDaftar />
    </div>
  );
}
